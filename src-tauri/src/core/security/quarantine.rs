//! 安全隔离区管理（移入隔离 / 一键还原 / 彻底销毁）
//!
//! 所有被隔离文件均封装为 `RCQ1` 魔数头 + XOR 去可执行化格式存入
//! `%LOCALAPPDATA%\CizhenyuClean\quarantine\`，避免隔离后被误点运行或引发其他杀软冲突。

use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use chrono::Utc;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::core::error::{RoomError, RoomResult};
use crate::core::registry::app_data_dir;
use crate::core::safe_fs::{guard_cleanup_path, safe_delete_within, trusted_path};
use crate::core::security::models::{QuarantineRecord, ThreatSeverity};

const QUARANTINE_MAGIC: &[u8; 4] = b"RCQ1";
const QUARANTINE_XOR_KEY: u8 = 0x5A;
const MAX_QUARANTINE_FILE_BYTES: u64 = 100 * 1024 * 1024;

fn quarantine_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

pub fn quarantine_dir() -> PathBuf {
    app_data_dir().join("quarantine")
}

fn quarantine_index_path() -> PathBuf {
    quarantine_dir().join("index.json")
}

fn load_index_unlocked() -> Vec<QuarantineRecord> {
    let Ok(bytes) = fs::read(quarantine_index_path()) else {
        return Vec::new();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn save_index_unlocked(records: &[QuarantineRecord]) -> RoomResult<()> {
    let dir = quarantine_dir();
    fs::create_dir_all(&dir)?;
    let unique = Uuid::new_v4().simple().to_string();
    let tmp = dir.join(format!("index.json.{unique}.tmp"));
    let data = serde_json::to_vec_pretty(records)?;
    {
        let mut f = File::create(&tmp)?;
        f.write_all(&data)?;
        f.sync_all()?;
    }
    if let Err(err) = fs::rename(&tmp, quarantine_index_path()) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    Ok(())
}

/// 列出当前隔离区全部记录
pub fn list_quarantine() -> Vec<QuarantineRecord> {
    let _guard = quarantine_lock().lock().unwrap_or_else(|e| e.into_inner());
    load_index_unlocked()
}

/// 计算字节切片的 SHA-256 十六进制摘要
pub fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// 将指定文件安全移入隔离区（先持久化隔离副本，再用句柄级删除移除原文件）
pub fn quarantine_file(
    raw_path: &str,
    reason: &str,
    severity: ThreatSeverity,
) -> RoomResult<QuarantineRecord> {
    let _guard = quarantine_lock().lock().unwrap_or_else(|e| e.into_inner());
    let path = Path::new(raw_path);
    guard_cleanup_path(path)?;

    let real_path = trusted_path(path)
        .ok_or_else(|| RoomError::InvalidTarget(format!("路径不存在或为重解析点: {raw_path}")))?;
    guard_cleanup_path(&real_path)?;

    if !real_path.is_file() {
        return Err(RoomError::InvalidTarget("仅支持隔离单个文件".into()));
    }

    let meta = fs::metadata(&real_path)?;
    if meta.len() > MAX_QUARANTINE_FILE_BYTES {
        return Err(RoomError::InvalidTarget(
            "文件超过 100 MB 隔离上限，请手动核查处理".into(),
        ));
    }

    let raw_bytes = fs::read(&real_path)?;
    let hash = sha256_hex(&raw_bytes);
    let id = Uuid::new_v4().to_string();
    let dir = quarantine_dir();
    fs::create_dir_all(&dir)?;

    let q_path = dir.join(format!("{id}.rcq"));
    let mut encoded = Vec::with_capacity(QUARANTINE_MAGIC.len() + raw_bytes.len());
    encoded.extend_from_slice(QUARANTINE_MAGIC);
    for b in &raw_bytes {
        encoded.push(b ^ QUARANTINE_XOR_KEY);
    }

    {
        let mut f = File::create(&q_path)?;
        f.write_all(&encoded)?;
        f.sync_all()?;
    }

    // NOTE: 隔离副本落盘后再用句柄级 safe_delete_within 移除原文件；若删除失败则撤销隔离副本
    if !safe_delete_within(&real_path, &real_path) {
        let _ = fs::remove_file(&q_path);
        return Err(RoomError::InUse(vec![real_path.display().to_string()]));
    }

    let file_name = real_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown")
        .to_string();

    let record = QuarantineRecord {
        id,
        original_path: real_path.to_string_lossy().into_owned(),
        file_name,
        quarantine_path: q_path.to_string_lossy().into_owned(),
        sha256: hash,
        size_bytes: meta.len(),
        reason: reason.to_string(),
        severity,
        quarantined_at: Utc::now().to_rfc3339(),
    };

    let mut records = load_index_unlocked();
    records.insert(0, record.clone());
    save_index_unlocked(&records)?;

    Ok(record)
}

/// 将隔离区文件按原路径一键还原（严格校验 SHA-256 且不覆盖已存在文件）
pub fn restore_quarantined_file(id: &str) -> RoomResult<String> {
    let _guard = quarantine_lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut records = load_index_unlocked();
    let idx = records
        .iter()
        .position(|r| r.id == id)
        .ok_or_else(|| RoomError::RecordNotFound(id.to_string()))?;

    let record = records[idx].clone();
    let q_path = Path::new(&record.quarantine_path);
    if !q_path.exists() {
        return Err(RoomError::NotFound(record.quarantine_path));
    }

    let orig_path = Path::new(&record.original_path);
    if orig_path.exists() {
        return Err(RoomError::InvalidTarget(format!(
            "原位置已存在同名文件，拒绝覆盖: {}",
            record.original_path
        )));
    }

    let encoded = fs::read(q_path)?;
    if encoded.len() < QUARANTINE_MAGIC.len() || &encoded[..4] != QUARANTINE_MAGIC {
        return Err(RoomError::VerificationFailed("隔离文件头已损坏".into()));
    }
    let decoded: Vec<u8> = encoded[4..].iter().map(|b| b ^ QUARANTINE_XOR_KEY).collect();
    let actual_hash = sha256_hex(&decoded);
    if actual_hash != record.sha256 {
        return Err(RoomError::VerificationFailed(
            "隔离文件 SHA-256 校验失败，拒绝还原".into(),
        ));
    }

    if let Some(parent) = orig_path.parent() {
        fs::create_dir_all(parent)?;
    }
    {
        let mut f = File::create(orig_path)?;
        f.write_all(&decoded)?;
        f.sync_all()?;
    }

    let _ = fs::remove_file(q_path);
    records.remove(idx);
    save_index_unlocked(&records)?;

    Ok(record.original_path)
}

/// 从隔离区彻底销毁指定记录与对应隔离文件
pub fn delete_quarantined_file(id: &str) -> RoomResult<()> {
    let _guard = quarantine_lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut records = load_index_unlocked();
    let idx = records
        .iter()
        .position(|r| r.id == id)
        .ok_or_else(|| RoomError::RecordNotFound(id.to_string()))?;

    let q_path = PathBuf::from(&records[idx].quarantine_path);
    if q_path.exists() {
        let _ = fs::remove_file(&q_path);
    }
    records.remove(idx);
    save_index_unlocked(&records)?;
    Ok(())
}
