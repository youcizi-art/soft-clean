//! 句柄级安全文件系统操作（借鉴 Roomy SafeFs）
//!
//! 所有校验和删除均基于同一个以 FILE_FLAG_OPEN_REPARSE_POINT 打开的内核句柄，
//! 防止检查与删除之间路径被替换为 Junction / Symlink（TOCTOU 攻击）。

use std::collections::HashSet;
use std::ffi::OsStr;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::path::{Path, PathBuf};

use windows_sys::Win32::Foundation::{
    CloseHandle, GetLastError, HANDLE, INVALID_HANDLE_VALUE,
};
use windows_sys::Win32::Storage::FileSystem::{
    CreateFileW, FileDispositionInfo, FileDispositionInfoEx, GetDiskFreeSpaceExW,
    GetDriveTypeW, GetFileAttributesW, GetFinalPathNameByHandleW, GetLongPathNameW,
    GetVolumeInformationW, SetFileInformationByHandle, FILE_ATTRIBUTE_REPARSE_POINT,
    FILE_DISPOSITION_FLAG_DELETE, FILE_DISPOSITION_FLAG_IGNORE_READONLY_ATTRIBUTE,
    FILE_DISPOSITION_FLAG_POSIX_SEMANTICS, FILE_DISPOSITION_INFO, FILE_DISPOSITION_INFO_EX,
    FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_READ_ATTRIBUTES,
    FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE, FILE_WRITE_ATTRIBUTES,
    INVALID_FILE_ATTRIBUTES, OPEN_EXISTING,
};
use windows_sys::Win32::System::WindowsProgramming::DRIVE_FIXED;

use crate::core::error::{RoomError, RoomResult};

const DELETE_ACCESS: u32 = 0x0001_0000;

/// RAII 包装的 Windows 句柄
pub struct OwnedHandle(pub HANDLE);

impl OwnedHandle {
    pub fn is_valid(&self) -> bool {
        self.0 != INVALID_HANDLE_VALUE && !self.0.is_null()
    }
}

impl Drop for OwnedHandle {
    fn drop(&mut self) {
        if self.is_valid() {
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

/// 将路径转换为以 NUL 结尾的 UTF-16 切片
pub fn to_wide_null(s: impl AsRef<OsStr>) -> Vec<u16> {
    s.as_ref().encode_wide().chain(std::iter::once(0)).collect()
}

/// 标准化为扩展长度路径前缀 `\\?\`，以支持超过 260 字符的超长路径
pub fn to_extended_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    if raw.starts_with(r"\\?\") {
        return raw.into_owned();
    }
    if let Some(rest) = raw.strip_prefix(r"\\") {
        return format!(r"\\?\UNC\{rest}");
    }
    format!(r"\\?\{raw}")
}

/// 剥离 `\\?\` 或 `\\?\UNC\` 前缀，便于展示与比对
pub fn strip_extended_prefix(raw: &str) -> String {
    if let Some(rest) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        raw.to_string()
    }
}

/// 统一去除普通目录的末尾反斜杠（保留盘符根目录如 `C:\`）
pub fn trim_trailing_sep(path: &str) -> String {
    let stripped = strip_extended_prefix(path);
    if stripped.len() <= 3 {
        return stripped;
    }
    stripped.trim_end_matches(['\\', '/']).to_string()
}

/// 展开 Windows 8.3 短路径（如 `C:\PROGRA~1\...`）
pub fn long_path(path: &Path) -> Option<String> {
    let ext = to_wide_null(to_extended_path(path));
    let mut buf = vec![0u16; 1024];
    let mut len = unsafe { GetLongPathNameW(ext.as_ptr(), buf.as_mut_ptr(), buf.len() as u32) };
    if len == 0 {
        return None;
    }
    if len as usize >= buf.len() {
        buf.resize(len as usize + 1, 0);
        len = unsafe { GetLongPathNameW(ext.as_ptr(), buf.as_mut_ptr(), buf.len() as u32) };
        if len == 0 || len as usize >= buf.len() {
            return None;
        }
    }
    let s = std::ffi::OsString::from_wide(&buf[..len as usize])
        .to_string_lossy()
        .into_owned();
    Some(trim_trailing_sep(&s))
}

/// 以不跟随重解析点的方式打开文件或目录本身
pub fn open_no_follow(path: &Path, for_delete: bool) -> RoomResult<OwnedHandle> {
    let access = FILE_READ_ATTRIBUTES
        | if for_delete {
            DELETE_ACCESS | FILE_WRITE_ATTRIBUTES
        } else {
            0
        };
    let wide = to_wide_null(to_extended_path(path));
    let handle = unsafe {
        CreateFileW(
            wide.as_ptr(),
            access,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            std::ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            std::ptr::null_mut(),
        )
    };
    let owned = OwnedHandle(handle);
    if !owned.is_valid() {
        let code = unsafe { GetLastError() };
        return Err(RoomError::Win32 {
            context: "CreateFileW(open_no_follow)",
            code,
        });
    }
    Ok(owned)
}

/// 从已打开句柄获取内核确认的真实路径
pub fn final_path_by_handle(handle: &OwnedHandle) -> Option<String> {
    let mut buf = vec![0u16; 1024];
    let mut len =
        unsafe { GetFinalPathNameByHandleW(handle.0, buf.as_mut_ptr(), buf.len() as u32, 0) };
    if len == 0 {
        return None;
    }
    if len as usize >= buf.len() {
        buf.resize(len as usize + 1, 0);
        len =
            unsafe { GetFinalPathNameByHandleW(handle.0, buf.as_mut_ptr(), buf.len() as u32, 0) };
        if len == 0 || len as usize >= buf.len() {
            return None;
        }
    }
    let s = std::ffi::OsString::from_wide(&buf[..len as usize])
        .to_string_lossy()
        .into_owned();
    Some(trim_trailing_sep(&s))
}

/// 获取路径属性，失败返回 None
pub fn file_attributes(path: &Path) -> Option<u32> {
    let wide = to_wide_null(to_extended_path(path));
    let attrs = unsafe { GetFileAttributesW(wide.as_ptr()) };
    if attrs == INVALID_FILE_ATTRIBUTES {
        None
    } else {
        Some(attrs)
    }
}

/// 检查路径自身是否为重解析点（Junction / Symlink / 挂载点）
pub fn is_reparse_point(path: &Path) -> bool {
    file_attributes(path)
        .map(|a| (a & FILE_ATTRIBUTE_REPARSE_POINT) != 0)
        .unwrap_or(false)
}

/// 返回路径经过校验后的真实位置；若任意一层经过重解析点或不存在则返回 None
pub fn trusted_path(path: &Path) -> Option<PathBuf> {
    let expected = long_path(path)?;
    let handle = open_no_follow(Path::new(&expected), false).ok()?;
    let real = final_path_by_handle(&handle)?;
    if !real.eq_ignore_ascii_case(&expected) {
        return None;
    }
    if is_reparse_point(Path::new(&expected)) {
        return None;
    }
    Some(PathBuf::from(real))
}

/// 判断 `real` 是否等于 `root` 或严格位于 `root` 内
pub fn is_inside(real: &str, root: &str) -> bool {
    let r = trim_trailing_sep(real).to_lowercase();
    let rt = trim_trailing_sep(root).to_lowercase();
    if r == rt {
        return true;
    }
    let prefix = if rt.ends_with('\\') {
        rt
    } else {
        format!("{rt}\\")
    };
    r.starts_with(&prefix)
}

/// 在已校验的同一句柄上执行安全删除（支持删除只读文件）
pub fn safe_delete_within(path: &Path, trusted_root: &Path) -> bool {
    let Ok(handle) = open_no_follow(path, true) else {
        return false;
    };
    let Some(real) = final_path_by_handle(&handle) else {
        return false;
    };
    if !is_inside(&real, &trusted_root.to_string_lossy()) {
        return false;
    }

    // NOTE: 优先使用 FileDispositionInfoEx 以原子忽略只读属性并使用 POSIX 删除语义
    let ex = FILE_DISPOSITION_INFO_EX {
        Flags: FILE_DISPOSITION_FLAG_DELETE
            | FILE_DISPOSITION_FLAG_POSIX_SEMANTICS
            | FILE_DISPOSITION_FLAG_IGNORE_READONLY_ATTRIBUTE,
    };
    let ok = unsafe {
        SetFileInformationByHandle(
            handle.0,
            FileDispositionInfoEx,
            &ex as *const _ as *const _,
            std::mem::size_of::<FILE_DISPOSITION_INFO_EX>() as u32,
        )
    };
    if ok != 0 {
        return true;
    }

    // 兼容旧文件系统（如 FAT / 部分网络盘）
    let classic = FILE_DISPOSITION_INFO { DeleteFile: 1 };
    unsafe {
        SetFileInformationByHandle(
            handle.0,
            FileDispositionInfo,
            &classic as *const _ as *const _,
            std::mem::size_of::<FILE_DISPOSITION_INFO>() as u32,
        ) != 0
    }
}

/// 返回禁止清理的顶层目录集合（全部转为小写无尾斜杠）
pub fn protected_cleanup_roots() -> HashSet<String> {
    let mut set = HashSet::new();
    let env_vars = [
        "SystemRoot",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
        "USERPROFILE",
        "APPDATA",
        "LOCALAPPDATA",
    ];
    for var in env_vars {
        if let Ok(val) = std::env::var(var) {
            let norm = trim_trailing_sep(&val).to_lowercase();
            if !norm.is_empty() {
                set.insert(norm);
            }
        }
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        for sub in ["Desktop", "Documents", "Downloads", "Pictures", "Videos", "Music"] {
            let p = Path::new(&profile).join(sub);
            set.insert(trim_trailing_sep(&p.to_string_lossy()).to_lowercase());
        }
    }
    set
}

/// 清理前最后一道防线
pub fn guard_cleanup_path(path: &Path) -> RoomResult<()> {
    let norm = trim_trailing_sep(&path.to_string_lossy()).to_lowercase();
    if norm.len() <= 3 || protected_cleanup_roots().contains(&norm) {
        return Err(RoomError::ProtectedPath(path.display().to_string()));
    }
    Ok(())
}

/// 获取指定路径所在卷的可用空间与总空间（字节）
pub fn disk_space(path: &Path) -> RoomResult<(u64, u64)> {
    let root = extract_volume_root(path)
        .ok_or_else(|| RoomError::InvalidTarget(path.display().to_string()))?;
    let wide = to_wide_null(root);
    let mut free_available = 0u64;
    let mut total_bytes = 0u64;
    let mut total_free = 0u64;
    let ok = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free_available,
            &mut total_bytes,
            &mut total_free,
        )
    };
    if ok == 0 {
        return Err(RoomError::Win32 {
            context: "GetDiskFreeSpaceExW",
            code: unsafe { GetLastError() },
        });
    }
    Ok((free_available, total_bytes))
}

/// 获取卷文件系统名称（例如 "NTFS"、"ReFS"、"FAT32"）
pub fn volume_filesystem_name(path: &Path) -> Option<String> {
    let root = extract_volume_root(path)?;
    let wide = to_wide_null(root);
    let mut fs_name = vec![0u16; 64];
    let ok = unsafe {
        GetVolumeInformationW(
            wide.as_ptr(),
            std::ptr::null_mut(),
            0,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            fs_name.as_mut_ptr(),
            fs_name.len() as u32,
        )
    };
    if ok == 0 {
        return None;
    }
    let end = fs_name.iter().position(|&c| c == 0).unwrap_or(fs_name.len());
    Some(
        std::ffi::OsString::from_wide(&fs_name[..end])
            .to_string_lossy()
            .into_owned(),
    )
}

/// 枚举所有本地固定磁盘根路径（如 `C:\`, `D:\`）
pub fn list_fixed_drives() -> Vec<DriveSummary> {
    let mut drives = Vec::new();
    for letter in b'A'..=b'Z' {
        let root = format!("{}:\\", letter as char);
        let wide = to_wide_null(&root);
        let dtype = unsafe { GetDriveTypeW(wide.as_ptr()) };
        if dtype != DRIVE_FIXED {
            continue;
        }
        let Ok((free_bytes, total_bytes)) = disk_space(Path::new(&root)) else {
            continue;
        };
        let label = volume_label(&root).unwrap_or_default();
        let file_system = volume_filesystem_name(Path::new(&root)).unwrap_or_default();
        drives.push(DriveSummary {
            root,
            label,
            file_system,
            total_bytes,
            free_bytes,
            used_bytes: total_bytes.saturating_sub(free_bytes),
        });
    }
    drives
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveSummary {
    pub root: String,
    pub label: String,
    pub file_system: String,
    pub total_bytes: u64,
    pub free_bytes: u64,
    pub used_bytes: u64,
}

fn volume_label(root: &str) -> Option<String> {
    let wide = to_wide_null(root);
    let mut name = vec![0u16; 261];
    let ok = unsafe {
        GetVolumeInformationW(
            wide.as_ptr(),
            name.as_mut_ptr(),
            name.len() as u32,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            0,
        )
    };
    if ok == 0 {
        return None;
    }
    let end = name.iter().position(|&c| c == 0).unwrap_or(name.len());
    Some(
        std::ffi::OsString::from_wide(&name[..end])
            .to_string_lossy()
            .into_owned(),
    )
}

/// 从路径提取盘符根目录（如 `D:\`）
pub fn extract_volume_root(path: &Path) -> Option<String> {
    let s = strip_extended_prefix(&path.to_string_lossy());
    let bytes = s.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        Some(format!("{}:\\", (bytes[0] as char).to_ascii_uppercase()))
    } else {
        None
    }
}
