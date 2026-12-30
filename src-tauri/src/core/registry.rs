//! 迁移台账与 WAL 崩溃恢复日志管理
//!
//! 统一存储于 `%LOCALAPPDATA%\CizhenyuClean\`：
//! - `migrations.json`：已迁移的连接台账
//! - `journal.json`：原子迁移过程 WAL 日志（每次状态切换先写 .tmp 再原子覆盖）

use std::collections::HashSet;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::error::RoomResult;
use crate::core::junction::{inspect_link, LinkType};
use crate::core::safe_fs::trim_trailing_sep;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MigrationStatus {
    Healthy,
    TargetMissing,
    VolumeOffline,
    LinkMissing,
    TargetMismatch,
    HasBackup,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrationRecord {
    pub id: String,
    pub label: String,
    pub source_path: String,
    pub target_path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub backup_path: Option<String>,
    pub link_type: LinkType,
    pub size_bytes: u64,
    pub file_count: u64,
    pub created_at: String,
    pub status: MigrationStatus,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JournalState {
    Prechecked,
    Copying,
    Verified,
    TargetReady,
    OriginalBackedUp,
    LinkCreated,
    Completed,
    RolledBack,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalEntry {
    pub task_id: String,
    pub label: String,
    pub source_path: String,
    pub target_path: String,
    pub temp_target_path: String,
    pub backup_path: String,
    pub state: JournalState,
    pub size_bytes: u64,
    pub file_count: u64,
    pub keep_backup: bool,
    pub updated_at: String,
}

/// 获取应用数据目录 `%LOCALAPPDATA%\CizhenyuClean`
pub fn app_data_dir() -> PathBuf {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local).join("CizhenyuClean")
    } else {
        std::env::temp_dir().join("CizhenyuClean")
    }
}

pub fn migrations_file_path() -> PathBuf {
    app_data_dir().join("migrations.json")
}

pub fn journal_file_path() -> PathBuf {
    app_data_dir().join("journal.json")
}

/// 进程内持久化写锁，防止并发读写台账与 WAL 日志产生竞态
fn registry_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

/// 原子写入 JSON：先写入同目录唯一 `.tmp` 并 fsync，再原子覆盖目标文件
fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> RoomResult<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let unique = Uuid::new_v4().simple().to_string();
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("data.json");
    let tmp_path = path.with_file_name(format!("{file_name}.{unique}.tmp"));
    let content = serde_json::to_vec_pretty(value)?;
    {
        let mut file = File::create(&tmp_path)?;
        file.write_all(&content)?;
        file.sync_all()?;
    }
    if let Err(err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(err.into());
    }
    Ok(())
}

fn read_json_or_default<T: for<'de> Deserialize<'de> + Default>(path: &Path) -> T {
    let Ok(bytes) = fs::read(path) else {
        return T::default();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

pub fn load_migrations() -> Vec<MigrationRecord> {
    read_json_or_default(&migrations_file_path())
}

pub fn save_migrations(records: &[MigrationRecord]) -> RoomResult<()> {
    let _guard = registry_lock().lock().unwrap_or_else(|e| e.into_inner());
    write_json_atomic(&migrations_file_path(), &records)
}

pub fn upsert_migration(record: MigrationRecord) -> RoomResult<()> {
    let _guard = registry_lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut records = load_migrations();
    records.retain(|r| r.id != record.id);
    records.insert(0, record);
    write_json_atomic(&migrations_file_path(), &records)
}

pub fn remove_migration(id: &str) -> RoomResult<()> {
    let _guard = registry_lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut records = load_migrations();
    records.retain(|r| r.id != id);
    write_json_atomic(&migrations_file_path(), &records)
}

/// 返回所有已迁移源路径的小写规范化集合，供清理器与残留检测保护使用
pub fn protected_migrated_sources() -> HashSet<String> {
    load_migrations()
        .into_iter()
        .map(|r| trim_trailing_sep(&r.source_path).to_lowercase())
        .collect()
}

/// 实时检测一条迁移记录的健康状态
pub fn evaluate_status(record: &MigrationRecord) -> MigrationStatus {
    let source = Path::new(&record.source_path);
    let target = Path::new(&record.target_path);

    let link_info = inspect_link(source).ok().flatten();
    let Some(info) = link_info else {
        return MigrationStatus::LinkMissing;
    };

    let expected_target = trim_trailing_sep(&record.target_path);
    let actual_target = trim_trailing_sep(&info.target_path.to_string_lossy());
    if !actual_target.eq_ignore_ascii_case(&expected_target) {
        return MigrationStatus::TargetMismatch;
    }

    // 检查目标盘是否在线（例如外接硬盘未挂载）
    if let Some(root) = crate::core::safe_fs::extract_volume_root(target) {
        if !Path::new(&root).exists() {
            return MigrationStatus::VolumeOffline;
        }
    }

    if !target.exists() {
        return MigrationStatus::TargetMissing;
    }

    if let Some(ref bak) = record.backup_path {
        if Path::new(bak).exists() {
            return MigrationStatus::HasBackup;
        }
    }

    MigrationStatus::Healthy
}

/// 读取并刷新所有台账记录的实时健康状态
pub fn list_migrations_with_health() -> Vec<MigrationRecord> {
    load_migrations()
        .into_iter()
        .map(|mut r| {
            r.status = evaluate_status(&r);
            r
        })
        .collect()
}

pub fn load_journal() -> Vec<JournalEntry> {
    read_json_or_default(&journal_file_path())
}

pub fn save_journal_entry(entry: &JournalEntry) -> RoomResult<()> {
    let _guard = registry_lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut entries = load_journal();
    entries.retain(|e| e.task_id != entry.task_id);
    entries.push(entry.clone());
    write_json_atomic(&journal_file_path(), &entries)
}

pub fn remove_journal_entry(task_id: &str) -> RoomResult<()> {
    let _guard = registry_lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut entries = load_journal();
    entries.retain(|e| e.task_id != task_id);
    write_json_atomic(&journal_file_path(), &entries)
}

/// 列出启动时发现的非终态崩溃恢复任务
pub fn list_recovery_tasks() -> Vec<JournalEntry> {
    load_journal()
        .into_iter()
        .filter(|e| !matches!(e.state, JournalState::Completed | JournalState::RolledBack))
        .collect()
}
