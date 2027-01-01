//! 安全扫描断点持久化管理
//!
//! 持久化于 `%LOCALAPPDATA%\RoomClear\security_checkpoint.json`（通过 app_data_dir 统一管理），
//! 写入时使用临时文件 + `sync_all` + 原子重命名，避免中断或异常退出导致断点文件损坏。

use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use uuid::Uuid;

use crate::core::error::RoomResult;
use crate::core::registry::app_data_dir;
use crate::core::security::models::{SecurityCheckpointSummary, SecurityScanCheckpoint};

fn checkpoint_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

fn checkpoint_file_path() -> PathBuf {
    app_data_dir().join("security_checkpoint.json")
}

/// 读取已持久化的安全扫描断点（若不存在或损坏则返回 None）
pub fn load_checkpoint() -> Option<SecurityScanCheckpoint> {
    let _guard = checkpoint_lock().lock().unwrap_or_else(|e| e.into_inner());
    let bytes = fs::read(checkpoint_file_path()).ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// 读取轻量断点摘要（用于前端首页展示「继续上次中断的扫描」卡片）
pub fn load_checkpoint_summary() -> Option<SecurityCheckpointSummary> {
    let cp = load_checkpoint()?;
    Some(SecurityCheckpointSummary {
        mode: cp.mode,
        custom_path: cp.custom_path,
        target_label: cp.target_label,
        scanned_files: cp.scanned_files,
        threats_found: cp.findings.len(),
        suspicious_found: cp.suspicious.len(),
        advisories_found: cp.advisories.len(),
        saved_at: cp.saved_at,
    })
}

/// 原子保存安全扫描断点到磁盘
pub fn save_checkpoint(checkpoint: &SecurityScanCheckpoint) -> RoomResult<()> {
    let _guard = checkpoint_lock().lock().unwrap_or_else(|e| e.into_inner());
    let path = checkpoint_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let unique = Uuid::new_v4().simple().to_string();
    let tmp = path.with_file_name(format!("security_checkpoint.json.{unique}.tmp"));
    let data = serde_json::to_vec_pretty(checkpoint)?;
    {
        let mut f = File::create(&tmp)?;
        f.write_all(&data)?;
        f.sync_all()?;
    }
    if let Err(err) = fs::rename(&tmp, &path) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    Ok(())
}

/// 清除已保存的安全扫描断点（扫描正常完成或用户放弃续扫时调用）
/// NOTE: 同时清理可能因异常强杀遗留的 `security_checkpoint.json.*.tmp` 临时文件，杜绝本地残留垃圾
pub fn clear_checkpoint() {
    let _guard = checkpoint_lock().lock().unwrap_or_else(|e| e.into_inner());
    let path = checkpoint_file_path();
    let _ = fs::remove_file(&path);
    if let Some(dir) = path.parent() {
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.filter_map(|e| e.ok()) {
                let name = entry.file_name().to_string_lossy().into_owned();
                if name.starts_with("security_checkpoint.json.") && name.ends_with(".tmp") {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }
    }
}
