//! 基于 SHA-256 绑定的安全白名单（防误报且防篡改）
//!
//! 持久化于 `%LOCALAPPDATA%\CizhenyuClean\security_whitelist.json`。
//! 信任记录同时绑定文件路径与 SHA-256；一旦文件后续被恶意修改导致哈希变化，
//! 白名单自动失效并恢复告警，避免形成安全后门。

use std::collections::HashSet;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use chrono::Utc;
use uuid::Uuid;

use crate::core::error::{RoomError, RoomResult};
use crate::core::registry::app_data_dir;
use crate::core::safe_fs::trim_trailing_sep;
use crate::core::security::models::WhitelistEntry;

fn whitelist_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

fn whitelist_file_path() -> PathBuf {
    app_data_dir().join("security_whitelist.json")
}

fn load_unlocked() -> Vec<WhitelistEntry> {
    let Ok(bytes) = fs::read(whitelist_file_path()) else {
        return Vec::new();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn save_unlocked(entries: &[WhitelistEntry]) -> RoomResult<()> {
    let path = whitelist_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let unique = Uuid::new_v4().simple().to_string();
    let tmp = path.with_file_name(format!("security_whitelist.json.{unique}.tmp"));
    let data = serde_json::to_vec_pretty(entries)?;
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

/// 列出所有白名单记录
pub fn list_whitelist() -> Vec<WhitelistEntry> {
    let _guard = whitelist_lock().lock().unwrap_or_else(|e| e.into_inner());
    load_unlocked()
}

/// 返回用于快速查询的 `(规范化小写路径, sha256)` 集合
pub fn trusted_hash_set() -> HashSet<(String, String)> {
    list_whitelist()
        .into_iter()
        .map(|e| (trim_trailing_sep(&e.file_path).to_lowercase(), e.sha256.to_lowercase()))
        .collect()
}

/// 添加一条绑定 SHA-256 的信任记录（同路径同哈希自动去重）
pub fn add_whitelist_entry(
    file_path: &str,
    sha256: &str,
    note: &str,
) -> RoomResult<WhitelistEntry> {
    let _guard = whitelist_lock().lock().unwrap_or_else(|e| e.into_inner());
    let norm = trim_trailing_sep(file_path);
    let file_name = Path::new(&norm)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown")
        .to_string();
    let hash_lower = sha256.trim().to_lowercase();
    if hash_lower.len() != 64 {
        return Err(RoomError::InvalidTarget("无效的 SHA-256 摘要".into()));
    }

    let mut entries = load_unlocked();
    if let Some(existing) = entries
        .iter()
        .find(|e| trim_trailing_sep(&e.file_path).eq_ignore_ascii_case(&norm) && e.sha256 == hash_lower)
    {
        return Ok(existing.clone());
    }

    let entry = WhitelistEntry {
        id: Uuid::new_v4().to_string(),
        file_path: norm,
        file_name,
        sha256: hash_lower,
        note: note.to_string(),
        added_at: Utc::now().to_rfc3339(),
    };
    entries.insert(0, entry.clone());
    save_unlocked(&entries)?;
    Ok(entry)
}

/// 移除白名单记录
pub fn remove_whitelist_entry(id: &str) -> RoomResult<()> {
    let _guard = whitelist_lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut entries = load_unlocked();
    let before = entries.len();
    entries.retain(|e| e.id != id);
    if entries.len() == before {
        return Err(RoomError::RecordNotFound(id.to_string()));
    }
    save_unlocked(&entries)
}
