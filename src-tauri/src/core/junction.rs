//! Windows 重解析点（Junction / Symlink）底层封装
//!
//! 优先使用 Junction（目录联接，IO_REPARSE_POINT_TAG_MOUNT_POINT）：
//! - 不需要管理员权限
//! - 支持本地盘符间目录透明跳转
//! - 对绝大多数桌面软件透明兼容

use std::ffi::OsString;
use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use windows_sys::Win32::Foundation::{GetLastError, ERROR_PRIVILEGE_NOT_HELD};
use windows_sys::Win32::Storage::FileSystem::{
    CreateDirectoryW, CreateFileW, CreateSymbolicLinkW, RemoveDirectoryW,
    FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT,
    FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    SYMBOLIC_LINK_FLAG_ALLOW_UNPRIVILEGED_CREATE, SYMBOLIC_LINK_FLAG_DIRECTORY,
};
use windows_sys::Win32::System::Ioctl::{FSCTL_GET_REPARSE_POINT, FSCTL_SET_REPARSE_POINT};
use windows_sys::Win32::System::IO::DeviceIoControl;

use crate::core::error::{RoomError, RoomResult};
use crate::core::safe_fs::{
    file_attributes, strip_extended_prefix, to_extended_path, to_wide_null, trim_trailing_sep,
    OwnedHandle,
};

pub const IO_REPARSE_POINT_TAG_MOUNT_POINT: u32 = 0xA000_0003;
pub const IO_REPARSE_POINT_TAG_SYMLINK: u32 = 0xA000_000C;
pub const MAXIMUM_REPARSE_DATA_BUFFER_SIZE: usize = 16 * 1024;
const GENERIC_WRITE: u32 = 0x4000_0000;
const SYMLINK_FLAG_RELATIVE: u32 = 0x0000_0001;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LinkType {
    Junction,
    SymlinkDir,
    SymlinkFile,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReparseInfo {
    pub link_type: LinkType,
    pub target_path: PathBuf,
    pub is_relative: bool,
}

/// 在 `link_path` 创建指向 `target_path` 的 NTFS Junction（目录联接）。
/// 若设置重解析点失败，会立即清理刚创建的空目录，避免留下空壳。
pub fn create_junction(link_path: &Path, target_path: &Path) -> RoomResult<()> {
    let target_clean = trim_trailing_sep(&target_path.to_string_lossy());
    if target_clean.len() <= 3 {
        return Err(RoomError::InvalidTarget(format!(
            "不能将盘符根目录作为迁移目标: {target_clean}"
        )));
    }

    let link_wide = to_wide_null(to_extended_path(link_path));
    let created = unsafe { CreateDirectoryW(link_wide.as_ptr(), std::ptr::null()) };
    if created == 0 {
        return Err(RoomError::Win32 {
            context: "CreateDirectoryW(junction)",
            code: unsafe { GetLastError() },
        });
    }

    let result = set_mount_point_reparse_point(link_path, &target_clean);
    if result.is_err() {
        // NOTE: 建链失败必须清理空壳目录，防止阻断后续回滚重命名
        unsafe {
            RemoveDirectoryW(link_wide.as_ptr());
        }
    }
    result
}

/// 构造 `REPARSE_DATA_BUFFER` 并调用 `FSCTL_SET_REPARSE_POINT`
fn set_mount_point_reparse_point(link_path: &Path, target_clean: &str) -> RoomResult<()> {
    let substitute_str = format!(r"\??\{target_clean}");
    let substitute_u16: Vec<u16> = OsString::from(&substitute_str).encode_wide().collect();
    let print_u16: Vec<u16> = OsString::from(target_clean).encode_wide().collect();

    let sub_byte_len = substitute_u16.len() * 2;
    let print_byte_len = print_u16.len() * 2;
    // MountPointReparseBuffer 头部 8 字节 + 两个带结尾 \0 的 UTF-16 字符串
    let reparse_data_len = 8 + sub_byte_len + 2 + print_byte_len + 2;
    let total_len = 8 + reparse_data_len;

    if total_len > MAXIMUM_REPARSE_DATA_BUFFER_SIZE {
        return Err(RoomError::InvalidTarget("目标路径过长，超出 NTFS 重解析点缓冲区上限".into()));
    }

    let mut buffer = vec![0u8; total_len];
    // Header: ReparseTag (u32), ReparseDataLength (u16), Reserved (u16)
    buffer[0..4].copy_from_slice(&IO_REPARSE_POINT_TAG_MOUNT_POINT.to_le_bytes());
    buffer[4..6].copy_from_slice(&(reparse_data_len as u16).to_le_bytes());
    buffer[6..8].copy_from_slice(&0u16.to_le_bytes());

    // MountPointReparseBuffer fields
    let sub_offset: u16 = 0;
    let sub_len: u16 = sub_byte_len as u16;
    let print_offset: u16 = (sub_byte_len + 2) as u16;
    let print_len: u16 = print_byte_len as u16;

    buffer[8..10].copy_from_slice(&sub_offset.to_le_bytes());
    buffer[10..12].copy_from_slice(&sub_len.to_le_bytes());
    buffer[12..14].copy_from_slice(&print_offset.to_le_bytes());
    buffer[14..16].copy_from_slice(&print_len.to_le_bytes());

    // PathBuffer
    let mut cursor = 16;
    for unit in substitute_u16 {
        buffer[cursor..cursor + 2].copy_from_slice(&unit.to_le_bytes());
        cursor += 2;
    }
    cursor += 2; // substitute null terminator
    for unit in print_u16 {
        buffer[cursor..cursor + 2].copy_from_slice(&unit.to_le_bytes());
        cursor += 2;
    }
    // 末尾两个字节已初始化为 0

    let link_wide = to_wide_null(to_extended_path(link_path));
    let handle = OwnedHandle(unsafe {
        CreateFileW(
            link_wide.as_ptr(),
            GENERIC_WRITE,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            std::ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            std::ptr::null_mut(),
        )
    });
    if !handle.is_valid() {
        return Err(RoomError::Win32 {
            context: "CreateFileW(set_junction)",
            code: unsafe { GetLastError() },
        });
    }

    let mut bytes_returned = 0u32;
    let ok = unsafe {
        DeviceIoControl(
            handle.0,
            FSCTL_SET_REPARSE_POINT,
            buffer.as_ptr() as *const _,
            buffer.len() as u32,
            std::ptr::null_mut(),
            0,
            &mut bytes_returned,
            std::ptr::null_mut(),
        )
    };
    if ok == 0 {
        return Err(RoomError::Win32 {
            context: "DeviceIoControl(FSCTL_SET_REPARSE_POINT)",
            code: unsafe { GetLastError() },
        });
    }
    Ok(())
}

/// 按需创建符号链接（单文件或 UNC 网络路径），支持开发者模式免提权创建
#[allow(dead_code)]
pub fn create_symlink(link_path: &Path, target_path: &Path, is_dir: bool) -> RoomResult<()> {
    let link_wide = to_wide_null(to_extended_path(link_path));
    let target_wide = to_wide_null(trim_trailing_sep(&target_path.to_string_lossy()));
    let mut flags = SYMBOLIC_LINK_FLAG_ALLOW_UNPRIVILEGED_CREATE;
    if is_dir {
        flags |= SYMBOLIC_LINK_FLAG_DIRECTORY;
    }

    let ok = unsafe { CreateSymbolicLinkW(link_wide.as_ptr(), target_wide.as_ptr(), flags) };
    if ok == 0 {
        let code = unsafe { GetLastError() };
        if code == ERROR_PRIVILEGE_NOT_HELD {
            return Err(RoomError::ElevationRequired);
        }
        return Err(RoomError::Win32 {
            context: "CreateSymbolicLinkW",
            code,
        });
    }
    Ok(())
}

/// 读取并解析重解析点信息；若路径不是重解析点或不存在则返回 None
pub fn inspect_link(path: &Path) -> RoomResult<Option<ReparseInfo>> {
    let Some(attrs) = file_attributes(path) else {
        return Ok(None);
    };
    if (attrs & FILE_ATTRIBUTE_REPARSE_POINT) == 0 {
        return Ok(None);
    }

    let wide = to_wide_null(to_extended_path(path));
    let handle = OwnedHandle(unsafe {
        CreateFileW(
            wide.as_ptr(),
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            std::ptr::null(),
            OPEN_EXISTING,
            FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
            std::ptr::null_mut(),
        )
    });
    if !handle.is_valid() {
        return Err(RoomError::Win32 {
            context: "CreateFileW(inspect_link)",
            code: unsafe { GetLastError() },
        });
    }

    let mut buffer = vec![0u8; MAXIMUM_REPARSE_DATA_BUFFER_SIZE];
    let mut bytes_returned = 0u32;
    let ok = unsafe {
        DeviceIoControl(
            handle.0,
            FSCTL_GET_REPARSE_POINT,
            std::ptr::null(),
            0,
            buffer.as_mut_ptr() as *mut _,
            buffer.len() as u32,
            &mut bytes_returned,
            std::ptr::null_mut(),
        )
    };
    if ok == 0 {
        return Err(RoomError::Win32 {
            context: "DeviceIoControl(FSCTL_GET_REPARSE_POINT)",
            code: unsafe { GetLastError() },
        });
    }

    let len = bytes_returned as usize;
    if len < 16 {
        return Ok(None);
    }

    let tag = u32::from_le_bytes(buffer[0..4].try_into().unwrap());
    match tag {
        IO_REPARSE_POINT_TAG_MOUNT_POINT => {
            let sub_offset = u16::from_le_bytes(buffer[8..10].try_into().unwrap()) as usize;
            let sub_len = u16::from_le_bytes(buffer[10..12].try_into().unwrap()) as usize;
            let start = 16 + sub_offset;
            let end = start + sub_len;
            if end > len {
                return Ok(None);
            }
            let target = decode_reparse_target(&buffer[start..end]);
            Ok(Some(ReparseInfo {
                link_type: LinkType::Junction,
                target_path: PathBuf::from(target),
                is_relative: false,
            }))
        }
        IO_REPARSE_POINT_TAG_SYMLINK => {
            if len < 20 {
                return Ok(None);
            }
            let sub_offset = u16::from_le_bytes(buffer[8..10].try_into().unwrap()) as usize;
            let sub_len = u16::from_le_bytes(buffer[10..12].try_into().unwrap()) as usize;
            let flags = u32::from_le_bytes(buffer[16..20].try_into().unwrap());
            let start = 20 + sub_offset;
            let end = start + sub_len;
            if end > len {
                return Ok(None);
            }
            let is_dir = (attrs & windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_DIRECTORY) != 0;
            let target = decode_reparse_target(&buffer[start..end]);
            Ok(Some(ReparseInfo {
                link_type: if is_dir {
                    LinkType::SymlinkDir
                } else {
                    LinkType::SymlinkFile
                },
                target_path: PathBuf::from(target),
                is_relative: (flags & SYMLINK_FLAG_RELATIVE) != 0,
            }))
        }
        _ => Ok(None),
    }
}

fn decode_reparse_target(bytes: &[u8]) -> String {
    let units: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .collect();
    let raw = OsString::from_wide(&units).to_string_lossy().into_owned();
    let cleaned = if let Some(rest) = raw.strip_prefix(r"\??\UNC\") {
        format!(r"\\{rest}")
    } else if let Some(rest) = raw.strip_prefix(r"\??\") {
        rest.to_string()
    } else {
        strip_extended_prefix(&raw)
    };
    trim_trailing_sep(&cleaned)
}

/// 安全移除目录型重解析点（仅删除链接本身，绝不触碰目标目录数据）。
/// 若路径不是重解析点，硬断言拒绝执行。
pub fn remove_junction_only(link_path: &Path) -> RoomResult<()> {
    let Some(info) = inspect_link(link_path)? else {
        return Err(RoomError::NotAReparsePoint(link_path.display().to_string()));
    };
    if info.link_type == LinkType::SymlinkFile {
        return Err(RoomError::NotAReparsePoint(link_path.display().to_string()));
    }

    let wide = to_wide_null(to_extended_path(link_path));
    let ok = unsafe { RemoveDirectoryW(wide.as_ptr()) };
    if ok == 0 {
        return Err(RoomError::Win32 {
            context: "RemoveDirectoryW(junction)",
            code: unsafe { GetLastError() },
        });
    }
    Ok(())
}

/// 检查路径的任意祖先目录是否为重解析点，防止套娃迁移
pub fn has_reparse_ancestor(path: &Path) -> bool {
    let mut current = path.parent();
    while let Some(dir) = current {
        let raw = dir.to_string_lossy();
        if raw.len() <= 3 {
            break;
        }
        if let Some(attrs) = file_attributes(dir) {
            if (attrs & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
                return true;
            }
        }
        current = dir.parent();
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::TempDir;

    #[test]
    fn junction_create_inspect_and_safe_remove() {
        let tmp = TempDir::new().unwrap();
        let target = tmp.path().join("目标 数据目录");
        let link = tmp.path().join("联接 入口");
        fs::create_dir_all(&target).unwrap();
        let payload = target.join("keep_me.txt");
        fs::write(&payload, b"important-data").unwrap();

        create_junction(&link, &target).expect("创建 Junction 应成功");

        let info = inspect_link(&link).unwrap().expect("应识别为重解析点");
        assert_eq!(info.link_type, LinkType::Junction);
        assert!(info
            .target_path
            .to_string_lossy()
            .eq_ignore_ascii_case(&trim_trailing_sep(&target.to_string_lossy())));
        assert!(link.join("keep_me.txt").exists());

        // 套娃祖先检测
        assert!(has_reparse_ancestor(&link.join("sub")));
        assert!(!has_reparse_ancestor(&target.join("sub")));

        // 仅移除链接本身，目标目录与数据必须完好无损
        remove_junction_only(&link).expect("移除 Junction 应成功");
        assert!(!link.exists());
        assert!(payload.exists());
        assert_eq!(fs::read(&payload).unwrap(), b"important-data");
    }

    #[test]
    fn refuse_to_remove_normal_directory_as_junction() {
        let tmp = TempDir::new().unwrap();
        let normal = tmp.path().join("normal_dir");
        fs::create_dir_all(&normal).unwrap();
        let file = normal.join("data.txt");
        fs::write(&file, b"hello").unwrap();

        let err = remove_junction_only(&normal).unwrap_err();
        assert!(matches!(err, RoomError::NotAReparsePoint(_)));
        assert!(file.exists());
    }
}

