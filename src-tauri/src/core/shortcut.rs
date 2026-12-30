//! 失效快捷方式（死链 `.lnk`）检测器
//!
//! 使用 Windows 原生 COM `IShellLinkW` + `IPersistFile` 解析目标路径，并遵循严格保守原则：
//! 1. 仅扫描用户桌面、开始菜单、任务栏固定目录（管理员模式下额外含公共桌面/公共开始菜单）
//! 2. 无真实文件系统路径的快捷方式（UWP/Store 应用、控制面板、MSI 广告快捷方式）一律跳过
//! 3. 网络 UNC 路径（`\\server\...`）一律跳过，避免局域网离线误判
//! 4. 目标盘符未在线（外接硬盘/U 盘未插入）一律跳过

use std::collections::HashSet;
use std::ffi::{c_void, OsString};
use std::fs;
use std::os::windows::ffi::OsStringExt;
use std::path::{Path, PathBuf};

use walkdir::WalkDir;
use windows_sys::core::GUID;
use windows_sys::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
    COINIT_APARTMENTTHREADED,
};

use crate::core::platform::is_admin;
use crate::core::safe_fs::{extract_volume_root, is_reparse_point, to_wide_null, trim_trailing_sep};

const CLSID_SHELL_LINK: GUID = GUID::from_u128(0x00021401_0000_0000_C000_000000000046);
const IID_ISHELL_LINK_W: GUID = GUID::from_u128(0x000214F9_0000_0000_C000_000000000046);
const IID_IPERSIST_FILE: GUID = GUID::from_u128(0x0000010B_0000_0000_C000_000000000046);

const STGM_READ: u32 = 0x0000_0000;
const SLGP_RAWPATH: u32 = 0x0004;

#[link(name = "kernel32")]
extern "system" {
    fn ExpandEnvironmentStringsW(lp_src: *const u16, lp_dst: *mut u16, n_size: u32) -> u32;
}

#[repr(C)]
struct IShellLinkWVtbl {
    query_interface:
        unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> i32,
    add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
    release: unsafe extern "system" fn(*mut c_void) -> u32,
    get_path: unsafe extern "system" fn(*mut c_void, *mut u16, i32, *mut c_void, u32) -> i32,
}

#[repr(C)]
struct IShellLinkW {
    vtbl: *const IShellLinkWVtbl,
}

#[repr(C)]
struct IPersistFileVtbl {
    query_interface:
        unsafe extern "system" fn(*mut c_void, *const GUID, *mut *mut c_void) -> i32,
    add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
    release: unsafe extern "system" fn(*mut c_void) -> u32,
    get_class_id: unsafe extern "system" fn(*mut c_void, *mut GUID) -> i32,
    is_dirty: unsafe extern "system" fn(*mut c_void) -> i32,
    load: unsafe extern "system" fn(*mut c_void, *const u16, u32) -> i32,
}

#[repr(C)]
struct IPersistFile {
    vtbl: *const IPersistFileVtbl,
}

#[derive(Debug, Clone)]
pub struct BrokenShortcut {
    pub lnk_path: PathBuf,
    pub display_name: String,
    pub location_label: String,
    pub missing_target: String,
    pub size_bytes: u64,
}

/// 展开 Windows 环境变量字符串（如 `%ProgramFiles%\Foo\bar.exe`）
fn expand_env_strings(raw: &str) -> String {
    if !raw.contains('%') {
        return raw.to_string();
    }
    let wide = to_wide_null(raw);
    let needed = unsafe { ExpandEnvironmentStringsW(wide.as_ptr(), std::ptr::null_mut(), 0) };
    if needed == 0 {
        return raw.to_string();
    }
    let mut buf = vec![0u16; needed as usize];
    let written =
        unsafe { ExpandEnvironmentStringsW(wide.as_ptr(), buf.as_mut_ptr(), buf.len() as u32) };
    if written == 0 || written as usize > buf.len() {
        return raw.to_string();
    }
    let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    OsString::from_wide(&buf[..end]).to_string_lossy().into_owned()
}

/// 使用已初始化的 COM 上下文解析 `.lnk` 的目标路径
unsafe fn resolve_lnk_target(lnk_path: &Path) -> Option<String> {
    let mut link_ptr: *mut c_void = std::ptr::null_mut();
    let hr = CoCreateInstance(
        &CLSID_SHELL_LINK,
        std::ptr::null_mut(),
        CLSCTX_INPROC_SERVER,
        &IID_ISHELL_LINK_W,
        &mut link_ptr,
    );
    if hr < 0 || link_ptr.is_null() {
        return None;
    }

    let link = link_ptr as *mut IShellLinkW;
    let mut persist_ptr: *mut c_void = std::ptr::null_mut();
    let hr_qi = ((*(*link).vtbl).query_interface)(link_ptr, &IID_IPERSIST_FILE, &mut persist_ptr);
    if hr_qi < 0 || persist_ptr.is_null() {
        ((*(*link).vtbl).release)(link_ptr);
        return None;
    }

    let persist = persist_ptr as *mut IPersistFile;
    let wide_lnk = to_wide_null(lnk_path.as_os_str());
    let hr_load = ((*(*persist).vtbl).load)(persist_ptr, wide_lnk.as_ptr(), STGM_READ);
    ((*(*persist).vtbl).release)(persist_ptr);

    let mut result = None;
    if hr_load >= 0 {
        let mut buf = vec![0u16; 1024];
        // 优先使用 SLGP_RAWPATH 保留原始环境变量，避免某些损坏记录被错误重定向
        let hr_path = ((*(*link).vtbl).get_path)(
            link_ptr,
            buf.as_mut_ptr(),
            buf.len() as i32,
            std::ptr::null_mut(),
            SLGP_RAWPATH,
        );
        if hr_path == 0 {
            let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
            if end > 0 {
                let raw = OsString::from_wide(&buf[..end])
                    .to_string_lossy()
                    .trim()
                    .to_string();
                if !raw.is_empty() {
                    result = Some(expand_env_strings(&raw));
                }
            }
        }
    }

    ((*(*link).vtbl).release)(link_ptr);
    result
}

/// 判定解析出的目标路径是否为“确定已失效的本地路径”
pub fn is_confirmed_broken_target(target: &str) -> bool {
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return false;
    }
    // 含未展开环境变量（说明变量不存在或格式特殊）或 UNC 网络路径，保守跳过
    if trimmed.contains('%') || trimmed.starts_with(r"\\") {
        return false;
    }
    let path = Path::new(trimmed);
    let Some(volume_root) = extract_volume_root(path) else {
        return false;
    };
    // NOTE: 离线盘符保护——若目标所在盘符当前未挂载（例如外接硬盘/U 盘未插入），绝不判为死链
    if !Path::new(&volume_root).exists() {
        return false;
    }
    !path.exists()
}

/// 扫描桌面、开始菜单与任务栏固定目录中的失效快捷方式
pub fn find_broken_shortcuts(protected_sources: &HashSet<String>) -> Vec<BrokenShortcut> {
    let profile = std::env::var("USERPROFILE").unwrap_or_default();
    let roaming = std::env::var("APPDATA").unwrap_or_default();
    let public_dir = std::env::var("PUBLIC").unwrap_or_default();
    let program_data =
        std::env::var("ProgramData").unwrap_or_else(|_| r"C:\ProgramData".to_string());
    let admin = is_admin();

    let mut scan_roots: Vec<(&str, PathBuf, usize)> = Vec::new();
    if !profile.is_empty() {
        scan_roots.push(("桌面", Path::new(&profile).join("Desktop"), 2));
    }
    if !roaming.is_empty() {
        scan_roots.push((
            "开始菜单",
            Path::new(&roaming)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs"),
            4,
        ));
        scan_roots.push((
            "任务栏固定",
            Path::new(&roaming)
                .join("Microsoft")
                .join("Internet Explorer")
                .join("Quick Launch")
                .join("User Pinned")
                .join("TaskBar"),
            1,
        ));
    }
    if admin {
        if !public_dir.is_empty() {
            scan_roots.push(("公共桌面", Path::new(&public_dir).join("Desktop"), 2));
        }
        scan_roots.push((
            "公共开始菜单",
            Path::new(&program_data)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs"),
            4,
        ));
    }

    let hr_init = unsafe { CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32) };
    let need_uninit = hr_init >= 0;

    let mut results = Vec::new();
    let mut seen = HashSet::new();

    for (label, root, max_depth) in scan_roots {
        if !root.exists() || is_reparse_point(&root) {
            continue;
        }
        let mut it = WalkDir::new(&root)
            .max_depth(max_depth)
            .follow_links(false)
            .into_iter();

        while let Some(res) = it.next() {
            let Ok(entry) = res else {
                continue;
            };
            let p = entry.path();
            if entry.file_type().is_dir() {
                if entry.depth() > 0 && is_reparse_point(p) {
                    it.skip_current_dir();
                }
                continue;
            }
            if is_reparse_point(p) {
                continue;
            }
            let is_lnk = p
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("lnk"))
                .unwrap_or(false);
            if !is_lnk {
                continue;
            }

            let norm = trim_trailing_sep(&p.to_string_lossy()).to_lowercase();
            if !seen.insert(norm.clone()) || protected_sources.contains(&norm) {
                continue;
            }

            let Some(target) = (unsafe { resolve_lnk_target(p) }) else {
                continue;
            };
            if !is_confirmed_broken_target(&target) {
                continue;
            }

            let size_bytes = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
            let display_name = p
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("失效快捷方式")
                .to_string();

            results.push(BrokenShortcut {
                lnk_path: p.to_path_buf(),
                display_name,
                location_label: label.to_string(),
                missing_target: target,
                size_bytes,
            });
        }
    }

    if need_uninit {
        unsafe {
            CoUninitialize();
        }
    }

    results.sort_by(|a, b| a.display_name.cmp(&b.display_name));
    results
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn broken_target_validation_respects_safety_guards() {
        // 空路径 / UNC 网络路径 / 未展开环境变量均保守跳过
        assert!(!is_confirmed_broken_target(""));
        assert!(!is_confirmed_broken_target(r"\\192.168.1.10\share\app.exe"));
        assert!(!is_confirmed_broken_target(r"%UNSET_VAR_XYZ%\app.exe"));

        // 不存在的离线盘符（如极少使用的 Q:\）不应被误判为死链
        if !Path::new(r"Q:\").exists() {
            assert!(!is_confirmed_broken_target(r"Q:\PortableApps\tool.exe"));
        }

        // 在线系统盘下明确不存在的路径应识别为死链
        assert!(is_confirmed_broken_target(
            r"C:\__cizhenyuclean_nonexistent_dir_99999__\missing.exe"
        ));

        // 真实存在的系统目录不应判为死链
        let win_dir = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".to_string());
        assert!(!is_confirmed_broken_target(&win_dir));
    }
}
