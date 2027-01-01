//! Tauri 命令层：只负责参数校验、异步调度与事件转发

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

use tauri::{AppHandle, Emitter, State};

use crate::core::cleaner::{run_clean_jobs, CleanJob, CleanResult};
use crate::core::error::{RoomError, RoomResult};
use crate::core::migrator::{
    adopt_external_link as core_adopt_external_link, classify_path as core_classify_path,
    delete_migration_backup_with_progress as core_delete_backup, execute_migration,
    list_migration_presets, precheck_migration as core_precheck, recover_task as core_recover_task,
    restore_migration_with_progress as core_restore_migration,
    scan_external_links as core_scan_external_links, ExternalLinkEntry, MigrationPreset,
    PathClassification, PrecheckReport, RecoveryAction,
};
use crate::core::platform::{
    is_admin as core_is_admin, open_directory as core_open_directory,
    open_steam_uninstall as core_open_steam_uninstall,
    open_windows_disk_cleanup as core_open_disk_cleanup, restart_as_admin as core_restart_admin,
    reveal_in_explorer as core_reveal_in_explorer, set_hibernation as core_set_hibernation,
};
use crate::core::registry::{
    list_migrations_with_health, list_recovery_tasks as core_list_recovery, JournalEntry,
    MigrationRecord,
};
use crate::core::safe_fs::{list_fixed_drives, trim_trailing_sep, DriveSummary};
use crate::core::scanner::{
    scan_cleanup_categories_for_drive_with_progress, scan_space_map as core_scan_space_map,
    CleanAction, CleanupCategory, SpaceScanResult,
};
use crate::core::security::checkpoint::{clear_checkpoint, load_checkpoint_summary};
use crate::core::security::defender::verify_with_defender;
use crate::core::security::intel::{
    get_intel_config_status as core_get_intel_config_status, query_cloud_intel,
    save_intel_config as core_save_intel_config, CloudIntelResult,
};
use crate::core::security::llm_reviewer::{
    get_llm_config_status as core_get_llm_config_status,
    review_finding_with_llm as core_review_finding_with_llm,
    save_llm_config as core_save_llm_config,
};
use crate::core::security::models::{
    DefenderCheckResult, IntelConfigStatus, LlmConfigStatus, LlmReviewResult, QuarantineRecord,
    ScanMode, SecurityCheckpointSummary, SecurityEngineInfo, SecurityScanReport, ThreatSeverity,
    WhitelistEntry,
};
use crate::core::security::quarantine::{
    delete_quarantined_file, list_quarantine, quarantine_file, restore_quarantined_file,
};
use crate::core::security::rules_updater::{
    import_local_yara_file, update_community_yara_rules as core_update_community_rules,
    RulesUpdateReport,
};
use crate::core::security::whitelist::{
    add_whitelist_entry, list_whitelist, remove_whitelist_entry,
};
use crate::core::security::yara_engine::{custom_rules_dir, reload_rules_bundle};
use crate::core::security::{
    get_engine_info, resume_security_scan as core_resume_security_scan, run_security_scan,
};

#[derive(Default)]
pub struct AppState {
    pub migration_cancel: Mutex<HashMap<String, Arc<AtomicBool>>>,
    pub space_scan_cancel: Mutex<Option<Arc<AtomicBool>>>,
    pub security_scan_cancel: Mutex<Option<Arc<AtomicBool>>>,
    /// 按盘符作用域缓存的清理扫描可信结果（scope_key -> (category_id -> CleanupCategory)）
    pub last_cleanup_scans: Mutex<HashMap<String, HashMap<String, CleanupCategory>>>,
}

fn cleanup_scope_key(drive_root: Option<&str>) -> String {
    crate::core::scanner::normalize_drive_root(drive_root)
        .map(|d| d.to_uppercase())
        .unwrap_or_else(|| "__all__".to_string())
}

/// 统一获取锁并容忍锁中毒，避免单个后台任务异常导致主进程崩溃
fn lock_unpoisoned<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

#[tauri::command]
pub fn is_admin() -> bool {
    core_is_admin()
}

#[tauri::command]
pub fn restart_as_admin(app: AppHandle) -> RoomResult<()> {
    core_restart_admin()?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub fn set_hibernation(enable: bool) -> RoomResult<bool> {
    core_set_hibernation(enable)
}

#[tauri::command]
pub fn open_windows_disk_cleanup() -> RoomResult<()> {
    core_open_disk_cleanup()
}

#[tauri::command]
pub fn open_steam_uninstall(app_id: String) -> RoomResult<()> {
    core_open_steam_uninstall(&app_id)
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> RoomResult<()> {
    core_reveal_in_explorer(&path)
}

#[tauri::command]
pub async fn open_directory(path: String) -> RoomResult<()> {
    tauri::async_runtime::spawn_blocking(move || core_open_directory(&path))
        .await
        .map_err(|e| RoomError::InvalidTarget(format!("打开目录任务异常: {e}")))?
}

#[tauri::command]
pub fn classify_migration_path(path: String) -> PathClassification {
    core_classify_path(&path)
}

#[tauri::command]
pub fn list_drives() -> Vec<DriveSummary> {
    list_fixed_drives()
}

#[tauri::command]
pub async fn scan_cleanup(
    app: AppHandle,
    state: State<'_, AppState>,
    drive_root: Option<String>,
) -> RoomResult<Vec<CleanupCategory>> {
    let scope_key = cleanup_scope_key(drive_root.as_deref());
    let categories = tauri::async_runtime::spawn_blocking(move || {
        scan_cleanup_categories_for_drive_with_progress(drive_root.as_deref(), |progress| {
            let _ = app.emit("cleanup-scan-progress", progress);
        })
    })
    .await
    .unwrap_or_default();

    // 按作用域分别缓存，支持多盘符来回切换查看并执行清理
    let mut scoped_map = HashMap::new();
    for cat in &categories {
        scoped_map.insert(cat.id.clone(), cat.clone());
    }
    lock_unpoisoned(&state.last_cleanup_scans).insert(scope_key, scoped_map);
    Ok(categories)
}

#[tauri::command]
pub async fn run_cleanup(
    state: State<'_, AppState>,
    jobs: Vec<CleanJob>,
    recycle_review: bool,
    drive_root: Option<String>,
) -> RoomResult<CleanResult> {
    let scope_key = cleanup_scope_key(drive_root.as_deref());
    // NOTE: 严格依据后端对应盘符作用域的缓存映射待清理条目，丢弃任何前端伪造路径
    let trusted_jobs: Vec<CleanJob> = {
        let scans = lock_unpoisoned(&state.last_cleanup_scans);
        let Some(cache) = scans.get(&scope_key) else {
            return Ok(CleanResult {
                freed_bytes: 0,
                recycled_bytes: 0,
                skipped_bytes: 0,
                deleted_files: 0,
            });
        };
        let mut verified = Vec::new();
        for job in jobs {
            let Some(cached_cat) = cache.get(&job.category_id) else {
                continue;
            };
            if cached_cat.blocked || cached_cat.action == CleanAction::ExternalOnly {
                continue;
            }
            let mut matched_items = Vec::new();
            for req_item in job.items {
                if let Some(trusted_item) = cached_cat.items.iter().find(|i| i.id == req_item.id) {
                    matched_items.push(trusted_item.clone());
                }
            }
            if !matched_items.is_empty() {
                verified.push(CleanJob {
                    category_id: cached_cat.id.clone(),
                    action: cached_cat.action,
                    items: matched_items,
                });
            }
        }
        verified
    };

    if trusted_jobs.is_empty() {
        return Ok(CleanResult {
            freed_bytes: 0,
            recycled_bytes: 0,
            skipped_bytes: 0,
            deleted_files: 0,
        });
    }

    let res = tauri::async_runtime::spawn_blocking(move || run_clean_jobs(trusted_jobs, recycle_review))
        .await
        .unwrap_or(CleanResult {
            freed_bytes: 0,
            recycled_bytes: 0,
            skipped_bytes: 0,
            deleted_files: 0,
        });
    Ok(res)
}

#[tauri::command]
pub async fn scan_space_map(root: String, state: State<'_, AppState>) -> RoomResult<SpaceScanResult> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut guard = lock_unpoisoned(&state.space_scan_cancel);
        if let Some(prev) = guard.replace(cancel.clone()) {
            prev.store(true, Ordering::Relaxed);
        }
    }
    let res = tauri::async_runtime::spawn_blocking(move || core_scan_space_map(&root, &cancel))
        .await
        .map_err(|e| RoomError::VerificationFailed(e.to_string()))?;
    Ok(res)
}

#[tauri::command]
pub fn cancel_space_scan(state: State<'_, AppState>) {
    if let Some(flag) = lock_unpoisoned(&state.space_scan_cancel).as_ref() {
        flag.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub async fn get_migration_presets(with_sizes: Option<bool>) -> Vec<MigrationPreset> {
    let calc = with_sizes.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || list_migration_presets(calc))
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub async fn precheck_migration(
    source_path: String,
    target_path: String,
) -> RoomResult<PrecheckReport> {
    tauri::async_runtime::spawn_blocking(move || core_precheck(&source_path, &target_path))
        .await
        .map_err(|e| crate::core::error::RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn start_migration(
    app: AppHandle,
    state: State<'_, AppState>,
    source_path: String,
    target_path: String,
    label: Option<String>,
    keep_backup: bool,
) -> RoomResult<MigrationRecord> {
    let cancel = Arc::new(AtomicBool::new(false));
    let cancel_key = trim_trailing_sep(&source_path).to_lowercase();
    {
        let mut map = lock_unpoisoned(&state.migration_cancel);
        if map.contains_key(&cancel_key) {
            return Err(RoomError::InvalidTarget(
                "该目录正在迁移中，请等待当前任务完成或取消后再试".into(),
            ));
        }
        map.insert(cancel_key.clone(), cancel.clone());
    }

    let app_clone = app.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        execute_migration(
            &source_path,
            &target_path,
            label,
            keep_backup,
            cancel,
            |progress| {
                let _ = app_clone.emit("migration-progress", progress);
            },
        )
    })
    .await
    .map_err(|e| RoomError::VerificationFailed(e.to_string()))?;

    lock_unpoisoned(&state.migration_cancel).remove(&cancel_key);
    res
}

#[tauri::command]
pub fn cancel_migration(source_path: String, state: State<'_, AppState>) {
    let cancel_key = trim_trailing_sep(&source_path).to_lowercase();
    if let Some(flag) = lock_unpoisoned(&state.migration_cancel).get(&cancel_key) {
        flag.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn list_migrations() -> Vec<MigrationRecord> {
    list_migrations_with_health()
}

#[tauri::command]
pub async fn scan_external_links(include_same_drive: Option<bool>) -> Vec<ExternalLinkEntry> {
    let include = include_same_drive.unwrap_or(false);
    tauri::async_runtime::spawn_blocking(move || core_scan_external_links(include))
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub async fn adopt_external_link(
    source_path: String,
    label: Option<String>,
) -> RoomResult<MigrationRecord> {
    tauri::async_runtime::spawn_blocking(move || core_adopt_external_link(&source_path, label))
        .await
        .map_err(|e| crate::core::error::RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn restore_migration(app: AppHandle, id: String, delete_target: bool) -> RoomResult<()> {
    tauri::async_runtime::spawn_blocking(move || {
        core_restore_migration(&id, delete_target, |progress| {
            let _ = app.emit("migration-op-progress", progress);
        })
    })
    .await
    .map_err(|e| crate::core::error::RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn delete_migration_backup(app: AppHandle, id: String) -> RoomResult<u64> {
    tauri::async_runtime::spawn_blocking(move || {
        core_delete_backup(&id, |progress| {
            let _ = app.emit("migration-op-progress", progress);
        })
    })
    .await
    .map_err(|e| crate::core::error::RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub fn list_recovery_tasks() -> Vec<JournalEntry> {
    core_list_recovery()
}

#[tauri::command]
pub async fn recover_task(task_id: String, action: RecoveryAction) -> RoomResult<()> {
    tauri::async_runtime::spawn_blocking(move || core_recover_task(&task_id, action))
        .await
        .map_err(|e| crate::core::error::RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn get_security_engine_info() -> SecurityEngineInfo {
    tauri::async_runtime::spawn_blocking(get_engine_info)
        .await
        .unwrap_or(SecurityEngineInfo {
            yara_builtin_rules: 0,
            yara_custom_rules: 0,
            ai_rule_count: 0,
            custom_rules_dir: String::new(),
            quarantine_count: 0,
            whitelist_count: 0,
            defender_available: false,
            builtin_agent_profiles: Vec::new(),
            last_rules_update: None,
        })
}

#[tauri::command]
pub async fn reload_yara_rules() -> RoomResult<SecurityEngineInfo> {
    tauri::async_runtime::spawn_blocking(|| {
        reload_rules_bundle().map_err(RoomError::VerificationFailed)?;
        Ok(get_engine_info())
    })
    .await
    .map_err(|e| RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn start_security_scan(
    app: AppHandle,
    state: State<'_, AppState>,
    mode: ScanMode,
    custom_path: Option<String>,
) -> RoomResult<SecurityScanReport> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut guard = lock_unpoisoned(&state.security_scan_cancel);
        if let Some(prev) = guard.replace(cancel.clone()) {
            prev.store(true, Ordering::Relaxed);
        }
    }

    let app_clone = app.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        run_security_scan(mode, custom_path.as_deref(), cancel, |progress| {
            let _ = app_clone.emit("security-scan-progress", progress);
        })
    })
    .await
    .map_err(|e| RoomError::VerificationFailed(e.to_string()))?;

    res
}

#[tauri::command]
pub fn cancel_security_scan(state: State<'_, AppState>) {
    if let Some(flag) = lock_unpoisoned(&state.security_scan_cancel).as_ref() {
        flag.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub async fn resume_security_scan(
    app: AppHandle,
    state: State<'_, AppState>,
) -> RoomResult<SecurityScanReport> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut guard = lock_unpoisoned(&state.security_scan_cancel);
        if let Some(prev) = guard.replace(cancel.clone()) {
            prev.store(true, Ordering::Relaxed);
        }
    }

    let app_clone = app.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        core_resume_security_scan(cancel, |progress| {
            let _ = app_clone.emit("security-scan-progress", progress);
        })
    })
    .await
    .map_err(|e| RoomError::VerificationFailed(e.to_string()))?;

    res
}

#[tauri::command]
pub fn get_security_scan_checkpoint() -> Option<SecurityCheckpointSummary> {
    load_checkpoint_summary()
}

#[tauri::command]
pub fn clear_security_scan_checkpoint() {
    clear_checkpoint();
}

#[tauri::command]
pub fn list_quarantine_records() -> Vec<QuarantineRecord> {
    list_quarantine()
}

#[tauri::command]
pub async fn quarantine_threat_file(
    path: String,
    reason: String,
    severity: ThreatSeverity,
) -> RoomResult<QuarantineRecord> {
    tauri::async_runtime::spawn_blocking(move || quarantine_file(&path, &reason, severity))
        .await
        .map_err(|e| RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn restore_quarantine_record(id: String) -> RoomResult<String> {
    tauri::async_runtime::spawn_blocking(move || restore_quarantined_file(&id))
        .await
        .map_err(|e| RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn delete_quarantine_record(id: String) -> RoomResult<()> {
    tauri::async_runtime::spawn_blocking(move || delete_quarantined_file(&id))
        .await
        .map_err(|e| RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub fn open_custom_rules_dir() -> RoomResult<String> {
    let dir = custom_rules_dir();
    std::fs::create_dir_all(&dir)?;
    let dir_str = dir.to_string_lossy().into_owned();
    core_reveal_in_explorer(&dir_str)?;
    Ok(dir_str)
}

#[tauri::command]
pub fn list_security_whitelist() -> Vec<WhitelistEntry> {
    list_whitelist()
}

#[tauri::command]
pub fn trust_security_file(
    file_path: String,
    sha256: String,
    note: String,
) -> RoomResult<WhitelistEntry> {
    add_whitelist_entry(&file_path, &sha256, &note)
}

#[tauri::command]
pub fn remove_security_whitelist(id: String) -> RoomResult<()> {
    remove_whitelist_entry(&id)
}

#[tauri::command]
pub async fn verify_file_with_defender(path: String) -> RoomResult<DefenderCheckResult> {
    tauri::async_runtime::spawn_blocking(move || verify_with_defender(&path))
        .await
        .map_err(|e| RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn update_community_yara_rules() -> RoomResult<RulesUpdateReport> {
    tauri::async_runtime::spawn_blocking(core_update_community_rules)
        .await
        .map_err(|e| RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn import_local_yara_rule(path: String) -> RoomResult<usize> {
    tauri::async_runtime::spawn_blocking(move || import_local_yara_file(&path))
        .await
        .map_err(|e| RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub async fn query_cloud_threat_intel(
    sha256: String,
    evidence: Option<String>,
) -> RoomResult<CloudIntelResult> {
    tauri::async_runtime::spawn_blocking(move || query_cloud_intel(&sha256, evidence.as_deref()))
        .await
        .map_err(|e| RoomError::VerificationFailed(e.to_string()))?
}

#[tauri::command]
pub fn get_intel_config_status() -> IntelConfigStatus {
    core_get_intel_config_status()
}

#[tauri::command]
pub fn save_intel_config(
    virustotal_api_key: Option<String>,
    hybrid_analysis_api_key: Option<String>,
) -> RoomResult<IntelConfigStatus> {
    core_save_intel_config(virustotal_api_key, hybrid_analysis_api_key)
}

#[tauri::command]
pub fn get_llm_config_status() -> LlmConfigStatus {
    core_get_llm_config_status()
}

#[tauri::command]
pub fn save_llm_config(
    endpoint: String,
    model: String,
    api_key: Option<String>,
) -> RoomResult<LlmConfigStatus> {
    core_save_llm_config(endpoint, model, api_key)
}

#[tauri::command]
pub async fn review_finding_with_llm(
    file_path: String,
    rule_id: String,
    rule_name: String,
    evidence: String,
    line_number: Option<usize>,
    locale: Option<String>,
) -> RoomResult<LlmReviewResult> {
    tauri::async_runtime::spawn_blocking(move || {
        core_review_finding_with_llm(
            &file_path,
            &rule_id,
            &rule_name,
            &evidence,
            line_number,
            locale.as_deref(),
        )
    })
    .await
    .map_err(|e| RoomError::VerificationFailed(e.to_string()))?
}
