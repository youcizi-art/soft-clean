mod commands;
mod core;

use commands::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            commands::is_admin,
            commands::restart_as_admin,
            commands::set_hibernation,
            commands::open_windows_disk_cleanup,
            commands::open_steam_uninstall,
            commands::reveal_in_explorer,
            commands::open_directory,
            commands::classify_migration_path,
            commands::list_drives,
            commands::scan_cleanup,
            commands::run_cleanup,
            commands::scan_space_map,
            commands::cancel_space_scan,
            commands::get_migration_presets,
            commands::precheck_migration,
            commands::start_migration,
            commands::cancel_migration,
            commands::list_migrations,
            commands::scan_external_links,
            commands::adopt_external_link,
            commands::restore_migration,
            commands::delete_migration_backup,
            commands::list_recovery_tasks,
            commands::recover_task,
            commands::get_security_engine_info,
            commands::reload_yara_rules,
            commands::start_security_scan,
            commands::cancel_security_scan,
            commands::resume_security_scan,
            commands::get_security_scan_checkpoint,
            commands::clear_security_scan_checkpoint,
            commands::list_quarantine_records,
            commands::quarantine_threat_file,
            commands::restore_quarantine_record,
            commands::delete_quarantine_record,
            commands::open_custom_rules_dir,
            commands::list_security_whitelist,
            commands::trust_security_file,
            commands::remove_security_whitelist,
            commands::verify_file_with_defender,
            commands::update_community_yara_rules,
            commands::import_local_yara_rule,
            commands::query_cloud_threat_intel,
            commands::get_intel_config_status,
            commands::save_intel_config,
            commands::get_llm_config_status,
            commands::save_llm_config,
            commands::review_finding_with_llm,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
