//! Windows 平台能力封装：管理员权限检测、运行中进程检测、移入回收站、系统工具调用

use std::collections::HashSet;
use std::path::Path;

use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::UI::Shell::{
    IsUserAnAdmin, SHFileOperationW, ShellExecuteExW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION,
    FOF_NOERRORUI, FOF_SILENT, FOF_WANTNUKEWARNING, FO_DELETE, SHELLEXECUTEINFOW, SHFILEOPSTRUCTW,
};

const COINIT_APARTMENTTHREADED: u32 = 0x2;

#[link(name = "ole32")]
extern "system" {
    fn CoInitializeEx(pv_reserved: *const std::ffi::c_void, dw_co_init: u32) -> i32;
    fn CoUninitialize();
}

#[link(name = "shell32")]
extern "system" {
    fn ILCreateFromPathW(psz_path: *const u16) -> *mut std::ffi::c_void;
    fn ILFree(pidl: *mut std::ffi::c_void);
    fn SHOpenFolderAndSelectItems(
        pidl_folder: *const std::ffi::c_void,
        cidl: u32,
        apidl: *const *const std::ffi::c_void,
        dw_flags: u32,
    ) -> i32;
}

use crate::core::error::{RoomError, RoomResult};
use crate::core::safe_fs::to_wide_null;

fn shell_execute(verb: Option<&str>, file: &str, params: Option<&str>, show: i32) -> bool {
    let verb_w = verb.map(to_wide_null);
    let file_w = to_wide_null(file);
    let params_w = params.map(to_wide_null);
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: 0,
        hwnd: std::ptr::null_mut(),
        lpVerb: verb_w.as_ref().map_or(std::ptr::null(), |v| v.as_ptr()),
        lpFile: file_w.as_ptr(),
        lpParameters: params_w.as_ref().map_or(std::ptr::null(), |p| p.as_ptr()),
        lpDirectory: std::ptr::null(),
        nShow: show,
        hInstApp: std::ptr::null_mut(),
        lpIDList: std::ptr::null_mut(),
        lpClass: std::ptr::null(),
        hkeyClass: std::ptr::null_mut(),
        dwHotKey: 0,
        Anonymous: unsafe { std::mem::zeroed() },
        hProcess: std::ptr::null_mut(),
    };
    unsafe { ShellExecuteExW(&mut info) != 0 }
}

/// 检测当前进程是否拥有管理员权限
pub fn is_admin() -> bool {
    unsafe { IsUserAnAdmin() != 0 }
}

/// 获取当前运行中的所有进程名（小写，不含 `.exe` 后缀）
pub fn running_process_names() -> HashSet<String> {
    let mut set = HashSet::new();
    let snap = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snap == INVALID_HANDLE_VALUE {
        return set;
    }

    let mut entry: PROCESSENTRY32W = unsafe { std::mem::zeroed() };
    entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;

    if unsafe { Process32FirstW(snap, &mut entry) } != 0 {
        loop {
            let end = entry
                .szExeFile
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(entry.szExeFile.len());
            let name = String::from_utf16_lossy(&entry.szExeFile[..end]).to_lowercase();
            let trimmed = name.strip_suffix(".exe").unwrap_or(&name);
            set.insert(trimmed.to_string());
            if unsafe { Process32NextW(snap, &mut entry) } == 0 {
                break;
            }
        }
    }

    unsafe {
        CloseHandle(snap);
    }
    set
}

/// 检测指定应用列表中有哪些正在运行，返回展示名称列表
pub fn find_running_apps(apps: &[(&str, &str)], running: &HashSet<String>) -> Vec<String> {
    let mut found = Vec::new();
    for &(proc_name, display_name) in apps {
        if running.contains(&proc_name.to_lowercase()) && !found.iter().any(|s| s == display_name) {
            found.push(display_name.to_string());
        }
    }
    found
}

/// 将单个文件或目录移入 Windows 回收站（若文件过大无法入站，Windows 会弹窗询问而非静默硬删）
pub fn send_to_recycle_bin(path: &Path) -> bool {
    let mut p_from: Vec<u16> = to_wide_null(path.as_os_str());
    // SHFileOperationW 的 pFrom 要求双 NUL 结尾
    p_from.push(0);

    let mut op = SHFILEOPSTRUCTW {
        hwnd: std::ptr::null_mut(),
        wFunc: FO_DELETE,
        pFrom: p_from.as_ptr(),
        pTo: std::ptr::null(),
        fFlags: (FOF_ALLOWUNDO
            | FOF_NOCONFIRMATION
            | FOF_SILENT
            | FOF_NOERRORUI
            | FOF_WANTNUKEWARNING) as u16,
        fAnyOperationsAborted: 0,
        hNameMappings: std::ptr::null_mut(),
        lpszProgressTitle: std::ptr::null(),
    };

    let rc = unsafe { SHFileOperationW(&mut op) };
    rc == 0 && op.fAnyOperationsAborted == 0
}

/// 通过 Windows `powercfg /hibernate off|on` 安全关闭或开启休眠（会弹出一次 UAC 授权）
pub fn set_hibernation(enable: bool) -> RoomResult<bool> {
    let args = if enable { "/hibernate on" } else { "/hibernate off" };
    Ok(shell_execute(Some("runas"), "powercfg.exe", Some(args), 0))
}

/// 打开 Windows 自带的磁盘清理工具（用于安全清除 Windows.old 等系统升级残留）
pub fn open_windows_disk_cleanup() -> RoomResult<()> {
    let sys_drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".to_string());
    let args = format!("/d {sys_drive}");
    if !shell_execute(None, "cleanmgr.exe", Some(&args), 1) {
        return Err(RoomError::InvalidTarget("无法启动 Windows 磁盘清理工具".into()));
    }
    Ok(())
}

/// 通过 Steam 协议安全卸载游戏（不在磁盘上硬删，避免 Steam 库状态不一致）
pub fn open_steam_uninstall(app_id: &str) -> RoomResult<()> {
    if !app_id.chars().all(|c| c.is_ascii_digit()) || app_id.is_empty() {
        return Err(RoomError::InvalidTarget("无效的 Steam AppId".into()));
    }
    let url = format!("steam://uninstall/{app_id}");
    if !shell_execute(None, &url, None, 1) {
        return Err(RoomError::InvalidTarget("无法唤起 Steam 卸载页面".into()));
    }
    Ok(())
}

/// 以管理员身份重启当前应用（用于扫描与清理 Windows 更新缓存/转储等系统级目录）
pub fn restart_as_admin() -> RoomResult<()> {
    let exe_path = std::env::current_exe()?;
    if !shell_execute(Some("runas"), &exe_path.to_string_lossy(), None, 1) {
        return Err(RoomError::ElevationRequired);
    }
    Ok(())
}

/// 在 Windows 资源管理器中定位并选中指定文件或目录
/// NOTE: 使用 Win32 原生 SHOpenFolderAndSelectItems，彻底避免命令行参数拼接注入风险
pub fn reveal_in_explorer(path: &str) -> RoomResult<()> {
    if path.contains('\0') || path.contains('\r') || path.contains('\n') {
        return Err(RoomError::InvalidTarget("路径包含非法控制字符".into()));
    }
    let target = Path::new(path);
    if !target.exists() {
        return Err(RoomError::NotFound(path.to_string()));
    }
    let wide = to_wide_null(target.as_os_str());
    unsafe {
        let hr_init = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
        let pidl = ILCreateFromPathW(wide.as_ptr());
        if pidl.is_null() {
            if hr_init >= 0 {
                CoUninitialize();
            }
            return Err(RoomError::InvalidTarget("无法解析目标路径".into()));
        }
        let hr = SHOpenFolderAndSelectItems(pidl, 0, std::ptr::null(), 0);
        ILFree(pidl);
        if hr_init >= 0 {
            CoUninitialize();
        }
        if hr < 0 {
            return Err(RoomError::InvalidTarget("无法打开资源管理器".into()));
        }
    }
    Ok(())
}

/// 直接在 Windows 资源管理器中打开指定目录
/// NOTE: 使用独立 explorer.exe 进程异步拉起，避免在 WebView2 STA 主线程上调用 ShellExecuteExW 引发 COM/DDE 死锁
pub fn open_directory(path: &str) -> RoomResult<()> {
    if path.contains('\0') || path.contains('\r') || path.contains('\n') {
        return Err(RoomError::InvalidTarget("路径包含非法控制字符".into()));
    }
    let normalized = {
        let mut s = path.trim().replace('/', "\\");
        // NOTE: 非盘符根目录（如 D:\）需去除尾部反斜杠，避免传入 explorer.exe 时引号转义异常
        while s.len() > 3 && s.ends_with('\\') {
            s.pop();
        }
        s
    };
    let target = Path::new(&normalized);
    if !target.is_absolute() {
        return Err(RoomError::InvalidTarget("仅支持绝对目录路径".into()));
    }
    if !target.exists() {
        return Err(RoomError::NotFound(normalized));
    }
    if !target.is_dir() {
        return Err(RoomError::InvalidTarget("目标不是有效目录".into()));
    }
    std::process::Command::new("explorer.exe")
        .arg(&normalized)
        .spawn()
        .map_err(|_| RoomError::InvalidTarget("无法打开对应目录".into()))?;
    Ok(())
}

/// 解析 Windows 系统代理或环境变量代理（供 ureq 访问 VirusTotal / Hybrid Analysis / 远程 LLM 使用）
pub fn detect_system_http_proxy() -> Option<String> {
    for key in ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"] {
        if let Ok(val) = std::env::var(key) {
            let trimmed = val.trim();
            if !trimmed.is_empty() {
                return Some(normalize_proxy_url(trimmed));
            }
        }
    }

    let hkcu = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER);
    let internet = hkcu
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings")
        .ok()?;
    let enabled: u32 = internet.get_value("ProxyEnable").unwrap_or(0);
    if enabled != 1 {
        return None;
    }
    let server: String = internet.get_value("ProxyServer").ok()?;
    parse_windows_proxy_server(&server)
}

fn normalize_proxy_url(raw: &str) -> String {
    if raw.contains("://") {
        raw.to_string()
    } else {
        format!("http://{raw}")
    }
}

fn parse_windows_proxy_server(server: &str) -> Option<String> {
    let trimmed = server.trim();
    if trimmed.is_empty() {
        return None;
    }
    // 兼容 "http=127.0.0.1:7897;https=127.0.0.1:7897" 与直接 "127.0.0.1:7897" 两种格式
    if trimmed.contains('=') {
        let mut fallback = None;
        for part in trimmed.split(';') {
            let Some((scheme, addr)) = part.split_once('=') else {
                continue;
            };
            let addr = addr.trim();
            if addr.is_empty() {
                continue;
            }
            if scheme.trim().eq_ignore_ascii_case("https") {
                return Some(normalize_proxy_url(addr));
            }
            if scheme.trim().eq_ignore_ascii_case("http") && fallback.is_none() {
                fallback = Some(normalize_proxy_url(addr));
            }
        }
        return fallback;
    }
    Some(normalize_proxy_url(trimmed))
}
