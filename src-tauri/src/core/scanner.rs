//! 磁盘空间扫描与多维度垃圾/痕迹/无效文件定向扫描

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use walkdir::WalkDir;
use windows_sys::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};

use crate::core::leftover::find_leftovers;
use crate::core::migrator::{classify_path, MigrationRiskLevel};
use crate::core::platform::{find_running_apps, is_admin, running_process_names};
use crate::core::registry::{load_migrations, protected_migrated_sources, MigrationStatus};
use crate::core::safe_fs::{extract_volume_root, is_reparse_point, to_wide_null, trim_trailing_sep};
use crate::core::shortcut::find_broken_shortcuts;
use crate::core::steam::dormant_steam_games;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SafetyTier {
    Safe,
    Review,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CleanAction {
    Delete,
    EmptyRecycleBin,
    ExternalOnly,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupItem {
    pub id: String,
    pub name: String,
    pub paths: Vec<String>,
    pub size_bytes: u64,
    pub file_count: u64,
    pub detail: String,
    pub min_age_hours: Option<u64>,
    pub whole_folder: bool,
    pub default_checked: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupCategory {
    pub id: String,
    pub title: String,
    pub description: String,
    pub safety: SafetyTier,
    pub action: CleanAction,
    pub default_checked: bool,
    pub requires_admin: bool,
    pub blocked: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    pub total_bytes: u64,
    pub items: Vec<CleanupItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MigratedBadge {
    pub target_path: String,
    pub saved_bytes: u64,
    pub status: MigrationStatus,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpaceNode {
    pub name: String,
    pub full_path: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub is_reparse_point: bool,
    pub risk_level: MigrationRiskLevel,
    pub risk_badge: String,
    pub risk_reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub migrated: Option<MigratedBadge>,
    pub children: Vec<SpaceNode>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupScanProgress {
    pub step_index: usize,
    pub total_steps: usize,
    pub step_title: String,
    pub found_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BigFile {
    pub full_path: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpaceScanResult {
    pub root: SpaceNode,
    pub total_files: u64,
    pub total_bytes: u64,
    pub big_files: Vec<BigFile>,
}

/// 统计目录体积和文件数，严格跳过 ReparsePoint 与 `.net` 单文件运行时解压目录
pub fn measure_path(path: &Path, min_age: Option<Duration>) -> (u64, u64) {
    if !path.exists() || is_reparse_point(path) {
        return (0, 0);
    }
    let cutoff = min_age.and_then(|age| SystemTime::now().checked_sub(age));

    if path.is_file() {
        let Ok(meta) = fs::metadata(path) else {
            return (0, 0);
        };
        if let Some(c) = cutoff {
            if let Ok(mtime) = meta.modified() {
                if mtime > c {
                    return (0, 0);
                }
            }
        }
        return (meta.len(), 1);
    }

    let mut bytes = 0u64;
    let mut files = 0u64;
    let mut it = WalkDir::new(path).follow_links(false).into_iter();
    while let Some(entry_res) = it.next() {
        let Ok(entry) = entry_res else {
            continue;
        };
        let p = entry.path();
        if entry.file_type().is_dir() {
            if entry.depth() > 0 && is_reparse_point(p) {
                it.skip_current_dir();
                continue;
            }
            if entry.file_name().to_string_lossy().eq_ignore_ascii_case(".net") {
                it.skip_current_dir();
                continue;
            }
            continue;
        }
        if is_reparse_point(p) {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if let Some(c) = cutoff {
            if let Ok(mtime) = meta.modified() {
                if mtime > c {
                    continue;
                }
            }
        }
        bytes = bytes.saturating_add(meta.len());
        files = files.saturating_add(1);
    }
    (bytes, files)
}

/// 查询 Windows 回收站大小与条目数；`drive_root` 为 `Some("D:\\")` 时仅查询该盘回收站
pub fn query_recycle_bin(drive_root: Option<&str>) -> (u64, u64) {
    let mut info = SHQUERYRBINFO {
        cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
        i64Size: 0,
        i64NumItems: 0,
    };
    let wide = drive_root.map(to_wide_null);
    let ptr = wide.as_ref().map_or(std::ptr::null(), |w| w.as_ptr());
    let hr = unsafe { SHQueryRecycleBinW(ptr, &mut info) };
    if hr == 0 {
        (info.i64Size.max(0) as u64, info.i64NumItems.max(0) as u64)
    } else {
        (0, 0)
    }
}

/// 标准化盘符根路径（例如 "d:" / "D:\\" -> Some("D:\\")）
pub fn normalize_drive_root(raw: Option<&str>) -> Option<String> {
    let s = raw?.trim();
    if s.is_empty() {
        return None;
    }
    extract_volume_root(Path::new(s))
}

/// 判断指定路径是否位于目标盘符上
fn path_on_drive(path: &str, drive_root: &str) -> bool {
    extract_volume_root(Path::new(path))
        .map(|r| r.eq_ignore_ascii_case(drive_root))
        .unwrap_or(false)
}

/// Chromium 缓存指纹识别（仅当同级存在 Code Cache / GPUCache / Cache\Cache_Data 时命中）
pub fn find_chromium_caches_under(root: &Path) -> Vec<PathBuf> {
    if !root.exists() || is_reparse_point(root) {
        return Vec::new();
    }
    let target_names = ["Cache", "Code Cache", "GPUCache"];
    let mut found = Vec::new();
    for entry in WalkDir::new(root)
        .max_depth(6)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if !entry.file_type().is_dir() {
            continue;
        }
        let p = entry.path();
        if is_reparse_point(p) {
            continue;
        }
        let name = entry.file_name().to_string_lossy();
        if !target_names.iter().any(|&t| t == name) {
            continue;
        }
        if found.iter().any(|f: &PathBuf| p.starts_with(f)) {
            continue;
        }
        if let Some(parent) = p.parent() {
            let is_chromium = parent.join("Code Cache").exists()
                || parent.join("GPUCache").exists()
                || parent.join("Cache").join("Cache_Data").exists();
            if is_chromium {
                found.push(p.to_path_buf());
            }
        }
    }
    found
}

fn subdirs_of(dir: &Path) -> Vec<PathBuf> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.is_dir() && !is_reparse_point(p))
        .collect()
}

/// 收集 Chromium 浏览器 `User Data` 目录下的用户配置文件目录（Default / Profile *）
fn find_chromium_profiles(user_data_dir: &Path) -> Vec<PathBuf> {
    if !user_data_dir.exists() || is_reparse_point(user_data_dir) {
        return Vec::new();
    }
    let mut profiles = Vec::new();
    for dir in subdirs_of(user_data_dir) {
        let Some(name) = dir.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let is_profile_name = name.eq_ignore_ascii_case("Default")
            || name.starts_with("Profile ")
            || name.eq_ignore_ascii_case("Guest Profile");
        if is_profile_name
            && (dir.join("Preferences").exists()
                || dir.join("History").exists()
                || dir.join("Web Data").exists())
        {
            profiles.push(dir);
        }
    }
    profiles
}

/// 收集指定目录下满足文件名过滤条件的顶层普通文件（绝不递归、跳过重解析点）
fn matching_files_in_dir<F>(dir: &Path, predicate: F) -> Vec<PathBuf>
where
    F: Fn(&str) -> bool,
{
    if !dir.exists() || is_reparse_point(dir) {
        return Vec::new();
    }
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            p.is_file()
                && !is_reparse_point(p)
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| predicate(&n.to_ascii_lowercase()))
                    .unwrap_or(false)
        })
        .collect()
}

fn make_running_note(names: Vec<String>) -> Option<String> {
    if names.is_empty() {
        None
    } else {
        Some(format!("{} 正在运行，部分被占用的缓存文件可能会被跳过", names.join("、")))
    }
}

fn make_item(
    id: impl Into<String>,
    name: impl Into<String>,
    paths: Vec<PathBuf>,
    min_age_hours: Option<u64>,
    default_checked: bool,
    protected: &HashSet<String>,
) -> Option<CleanupItem> {
    let min_age = min_age_hours.map(|h| Duration::from_secs(h * 3600));
    let mut existing = Vec::new();
    let mut size_bytes = 0u64;
    let mut file_count = 0u64;
    let mut seen = HashSet::new();

    for p in paths {
        if !p.exists() || is_reparse_point(&p) {
            continue;
        }
        let norm = trim_trailing_sep(&p.to_string_lossy()).to_lowercase();
        if !seen.insert(norm.clone()) || protected.contains(&norm) {
            continue;
        }
        let (b, f) = measure_path(&p, min_age);
        if b > 0 {
            size_bytes = size_bytes.saturating_add(b);
            file_count = file_count.saturating_add(f);
            existing.push(p.display().to_string());
        }
    }

    if size_bytes == 0 {
        return None;
    }

    Some(CleanupItem {
        id: id.into(),
        name: name.into(),
        paths: existing,
        size_bytes,
        file_count,
        detail: format!("{file_count} 个文件"),
        min_age_hours,
        whole_folder: false,
        default_checked,
        app_id: None,
    })
}

#[allow(clippy::too_many_arguments)]
fn build_category(
    id: &str,
    title: &str,
    description: &str,
    safety: SafetyTier,
    action: CleanAction,
    default_checked: bool,
    requires_admin: bool,
    blocked: bool,
    note: Option<String>,
    mut items: Vec<CleanupItem>,
) -> CleanupCategory {
    items.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    let total_bytes = items.iter().map(|i| i.size_bytes).sum();
    CleanupCategory {
        id: id.to_string(),
        title: title.to_string(),
        description: description.to_string(),
        safety,
        action,
        default_checked,
        requires_admin,
        blocked,
        note,
        total_bytes,
        items,
    }
}

fn collect_downloads_files(downloads: &Path) -> Vec<(PathBuf, fs::Metadata)> {
    if !downloads.exists() || is_reparse_point(downloads) {
        return Vec::new();
    }
    let mut files = Vec::new();
    let mut it = WalkDir::new(downloads).follow_links(false).into_iter();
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
        if let Ok(meta) = entry.metadata() {
            files.push((p.to_path_buf(), meta));
        }
    }
    files
}

fn touched_time(meta: &fs::Metadata) -> SystemTime {
    let created = meta.created().unwrap_or(SystemTime::UNIX_EPOCH);
    let modified = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
    created.max(modified)
}

/// 按指定盘符（或全系统）执行垃圾扫描并回调实时进度
/// - `drive_root = None`：完整 13 类全系统扫描
/// - `drive_root = Some("C:\\")`（系统盘）：完整 13 类扫描，并严格过滤仅保留该盘路径与回收站
/// - `drive_root = Some("D:\\")`（非系统数据盘）：该盘专属深度清理扫描（回收站/Steam/缓存/日志/安装包/大归档）
pub fn scan_cleanup_categories_for_drive_with_progress<F>(
    drive_root: Option<&str>,
    on_progress: F,
) -> Vec<CleanupCategory>
where
    F: Fn(CleanupScanProgress),
{
    let normalized_drive = normalize_drive_root(drive_root);
    let win_dir = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".to_string());
    let sys_drive = extract_volume_root(Path::new(&win_dir)).unwrap_or_else(|| r"C:\".to_string());

    if let Some(ref target_drive) = normalized_drive {
        if !target_drive.eq_ignore_ascii_case(&sys_drive) {
            return scan_non_system_drive_with_progress(target_drive, on_progress);
        }
    }

    let mut categories =
        scan_system_cleanup_categories_with_progress(normalized_drive.as_deref(), on_progress);

    // 若用户显式选中了系统盘（如 C:\），过滤掉落在其他盘符的条目（如安装在 D 盘的 Steam 游戏或已迁移到 D 盘的 Downloads）
    if let Some(ref target_drive) = normalized_drive {
        categories = categories
            .into_iter()
            .filter_map(|mut cat| {
                if cat.blocked || cat.action == CleanAction::EmptyRecycleBin {
                    return Some(cat);
                }
                cat.items.retain(|item| {
                    item.paths.iter().any(|p| path_on_drive(p, target_drive))
                });
                if cat.items.is_empty() {
                    return None;
                }
                cat.total_bytes = cat.items.iter().map(|i| i.size_bytes).sum();
                Some(cat)
            })
            .collect();
    }

    categories
}

/// 非系统数据盘（如 D:\ / E:\ / F:\）专属清理扫描
fn scan_non_system_drive_with_progress<F>(
    drive_root: &str,
    on_progress: F,
) -> Vec<CleanupCategory>
where
    F: Fn(CleanupScanProgress),
{
    let drive_label = drive_root.trim_end_matches('\\');
    let total_steps = 6usize;
    let mut step_index = 0usize;
    let mut found_bytes = 0u64;
    let mut emit = |title: String, added: u64| {
        step_index += 1;
        found_bytes = found_bytes.saturating_add(added);
        on_progress(CleanupScanProgress {
            step_index,
            total_steps,
            step_title: title,
            found_bytes,
        });
    };

    let protected = protected_migrated_sources();
    let mut categories = Vec::new();

    // 1. 该盘回收站
    let (rb_size, rb_items) = query_recycle_bin(Some(drive_root));
    emit(format!("正在检查 {drive_label} 回收站…"), rb_size);
    if rb_size > 0 {
        categories.push(build_category(
            "recycle",
            &format!("{drive_label} 回收站"),
            "仅清空当前选中盘符回收站中的已删除文件，不影响其他磁盘。",
            SafetyTier::Safe,
            CleanAction::EmptyRecycleBin,
            true,
            false,
            false,
            None,
            vec![CleanupItem {
                id: format!("recycle_{drive_label}"),
                name: format!("{drive_label} 回收站"),
                paths: vec![drive_root.to_string()],
                size_bytes: rb_size,
                file_count: rb_items,
                detail: format!("{rb_items} 个项目"),
                min_age_hours: None,
                whole_folder: false,
                default_checked: true,
                app_id: None,
            }],
        ));
    }

    // 2. 位于该盘的 Steam 久未玩游戏
    let steam_items: Vec<CleanupItem> = dormant_steam_games()
        .into_iter()
        .filter(|(g, _)| path_on_drive(&g.install_path.to_string_lossy(), drive_root))
        .map(|(g, idle_days)| CleanupItem {
            id: format!("steam_{}", g.app_id),
            name: g.name,
            paths: vec![g.install_path.display().to_string()],
            size_bytes: g.size_bytes,
            file_count: 1,
            detail: match idle_days {
                Some(d) => format!("上次游玩：{d} 天前"),
                None => "从未游玩".into(),
            },
            min_age_hours: None,
            whole_folder: false,
            default_checked: false,
            app_id: Some(g.app_id),
        })
        .collect();
    let steam_total: u64 = steam_items.iter().map(|i| i.size_bytes).sum();
    emit(format!("正在检测 {drive_label} Steam 游戏库…"), steam_total);
    if !steam_items.is_empty() {
        categories.push(build_category(
            "games",
            &format!("{drive_label} 久未游玩的 Steam 游戏"),
            "位于当前盘符且超过 2 个月未启动的游戏（唤起 Steam 安全卸载）。",
            SafetyTier::Review,
            CleanAction::ExternalOnly,
            false,
            false,
            false,
            None,
            steam_items,
        ));
    }

    // 3~6. 遍历该盘目录（最大深度 5，跳过重解析点与系统隐藏目录），一次遍历同步收集缓存、日志、安装包与大归档
    let skip_root_names: HashSet<&str> = [
        "$recycle.bin",
        "system volume information",
        "recovery",
        "windows",
        "windowsapps",
        "wpsystem",
        "program files",
        "program files (x86)",
        "msocache",
        "perflogs",
    ]
    .into_iter()
    .collect();

    let cache_dir_names: HashSet<&str> = [
        "__pycache__",
        ".pytest_cache",
        ".mypy_cache",
        ".ruff_cache",
        ".parcel-cache",
        ".turbo",
        "gpucache",
        "code cache",
        "shadercache",
        "dxcache",
        "glcache",
        "htmlcache",
    ]
    .into_iter()
    .collect();

    let now = SystemTime::now();
    let cutoff_1d = now.checked_sub(Duration::from_secs(24 * 3600));
    let cutoff_7d = now.checked_sub(Duration::from_secs(7 * 86400));
    let cutoff_30d = now.checked_sub(Duration::from_secs(30 * 86400));

    let mut cache_items: Vec<CleanupItem> = Vec::new();
    let mut log_paths: Vec<PathBuf> = Vec::new();
    let mut log_bytes = 0u64;
    let mut log_count = 0u64;
    let mut installer_items: Vec<CleanupItem> = Vec::new();
    let mut big_archive_items: Vec<CleanupItem> = Vec::new();

    let mut visited_cache_roots: Vec<PathBuf> = Vec::new();
    let mut it = WalkDir::new(drive_root)
        .max_depth(5)
        .follow_links(false)
        .into_iter();

    while let Some(res) = it.next() {
        let Ok(entry) = res else {
            continue;
        };
        if entry.depth() == 0 {
            continue;
        }
        let p = entry.path();
        if is_reparse_point(p) {
            if entry.file_type().is_dir() {
                it.skip_current_dir();
            }
            continue;
        }

        let norm = trim_trailing_sep(&p.to_string_lossy()).to_lowercase();
        if protected.contains(&norm) {
            if entry.file_type().is_dir() {
                it.skip_current_dir();
            }
            continue;
        }

        let file_name = entry.file_name().to_string_lossy();
        let name_lower = file_name.to_lowercase();

        if entry.file_type().is_dir() {
            if entry.depth() == 1 && skip_root_names.contains(name_lower.as_str()) {
                it.skip_current_dir();
                continue;
            }
            // 用户级安装目录（如 %LOCALAPPDATA%\Programs\…），不可当作闲置安装包扫描
            if name_lower == "programs"
                && p.parent()
                    .and_then(|par| par.file_name())
                    .map(|n| n.to_string_lossy().eq_ignore_ascii_case("local"))
                    .unwrap_or(false)
            {
                it.skip_current_dir();
                continue;
            }
            if name_lower == ".git" || name_lower == ".net" {
                it.skip_current_dir();
                continue;
            }

            // 命中可安全再生的缓存目录（含 node_modules/.cache 或 Chromium 指纹 Cache）
            let is_known_cache = cache_dir_names.contains(name_lower.as_str())
                || (name_lower == ".cache"
                    && p.parent()
                        .and_then(|par| par.file_name())
                        .map(|n| n.to_string_lossy().eq_ignore_ascii_case("node_modules"))
                        .unwrap_or(false))
                || (name_lower == "cache" && p.join("Cache_Data").exists());

            if is_known_cache {
                if !visited_cache_roots.iter().any(|r| p.starts_with(r)) {
                    let (b, f) = measure_path(p, None);
                    if b >= 1024 * 1024 {
                        visited_cache_roots.push(p.to_path_buf());
                        let parent_name = p
                            .parent()
                            .and_then(|par| par.file_name())
                            .and_then(|n| n.to_str())
                            .unwrap_or(drive_label);
                        cache_items.push(CleanupItem {
                            id: format!("dcache_{}", cache_items.len()),
                            name: format!("{parent_name} · {file_name}"),
                            paths: vec![p.display().to_string()],
                            size_bytes: b,
                            file_count: f,
                            detail: format!("{f} 个缓存文件"),
                            min_age_hours: None,
                            whole_folder: false,
                            default_checked: true,
                            app_id: None,
                        });
                    }
                }
                it.skip_current_dir();
                continue;
            }

            // 临时目录（Temp / tmp，仅统计超过 24 小时的文件）
            if (name_lower == "temp" || name_lower == "tmp") && entry.depth() <= 3 {
                let (b, f) = measure_path(p, Some(Duration::from_secs(24 * 3600)));
                if b >= 1024 * 1024 {
                    cache_items.push(CleanupItem {
                        id: format!("dtemp_{}", cache_items.len()),
                        name: format!("临时目录 ({file_name})"),
                        paths: vec![p.display().to_string()],
                        size_bytes: b,
                        file_count: f,
                        detail: format!("{f} 个过期临时文件"),
                        min_age_hours: Some(24),
                        whole_folder: false,
                        default_checked: true,
                        app_id: None,
                    });
                }
                it.skip_current_dir();
                continue;
            }

            continue;
        }

        // 文件级检查
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let len = meta.len();
        let ext = p
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        let mtime = touched_time(&meta);

        // 过期日志 / 崩溃转储 / 临时碎片文件
        if matches!(ext.as_str(), "dmp" | "tmp" | "log") && len >= 512 * 1024 {
            let is_old = match ext.as_str() {
                "tmp" => cutoff_1d.map_or(true, |c| mtime <= c),
                _ => cutoff_7d.map_or(true, |c| mtime <= c),
            };
            if is_old && log_paths.len() < 300 {
                log_paths.push(p.to_path_buf());
                log_bytes = log_bytes.saturating_add(len);
                log_count = log_count.saturating_add(1);
            }
            continue;
        }

        // 旧安装包（.msi / .msix / .iso，或下载/临时区且名称明显为安装包的 .exe）
        // 注意：禁止用“浅层目录 + 大 exe”误判已安装程序
        let in_disposable_tree = norm.contains("\\downloads\\")
            || norm.contains("\\download\\")
            || norm.contains("\\desktop\\")
            || norm.contains("\\temp\\")
            || norm.contains("\\tmp\\")
            || norm.contains("\\$recycle.bin\\");
        let looks_like_installer_name = name_lower.contains("setup")
            || name_lower.contains("installer")
            || name_lower.contains("install_")
            || name_lower.contains("-install")
            || name_lower.contains("_install")
            || name_lower.starts_with("install");
        let is_installer_ext = matches!(ext.as_str(), "msi" | "msix" | "msixbundle" | "iso")
            || (ext == "exe"
                && len >= 15 * 1024 * 1024
                && in_disposable_tree
                && looks_like_installer_name);
        if is_installer_ext && len >= 10 * 1024 * 1024 && cutoff_7d.map_or(true, |c| mtime <= c) {
            if installer_items.len() < 50 {
                let days = now
                    .duration_since(mtime)
                    .map(|d| d.as_secs() / 86400)
                    .unwrap_or(7);
                installer_items.push(CleanupItem {
                    id: format!("dinst_{}", installer_items.len()),
                    name: file_name.to_string(),
                    paths: vec![p.display().to_string()],
                    size_bytes: len,
                    file_count: 1,
                    detail: format!("{days} 天前 · 安装包/镜像"),
                    min_age_hours: None,
                    whole_folder: false,
                    default_checked: false,
                    app_id: None,
                });
            }
            continue;
        }

        // 超大闲置归档与压缩包（>= 500 MB 且 30 天未动）
        if matches!(ext.as_str(), "zip" | "rar" | "7z" | "tar" | "gz" | "xz")
            && len >= 500 * 1024 * 1024
            && cutoff_30d.map_or(true, |c| mtime <= c)
        {
            if big_archive_items.len() < 30 {
                let days = now
                    .duration_since(mtime)
                    .map(|d| d.as_secs() / 86400)
                    .unwrap_or(30);
                big_archive_items.push(CleanupItem {
                    id: format!("dbig_{}", big_archive_items.len()),
                    name: file_name.to_string(),
                    paths: vec![p.display().to_string()],
                    size_bytes: len,
                    file_count: 1,
                    detail: format!("{days} 天未动 · 大压缩包"),
                    min_age_hours: None,
                    whole_folder: false,
                    default_checked: false,
                    app_id: None,
                });
            }
        }
    }

    let cache_total: u64 = cache_items.iter().map(|i| i.size_bytes).sum();
    emit(format!("正在汇总 {drive_label} 缓存与临时目录…"), cache_total);
    if !cache_items.is_empty() {
        categories.push(build_category(
            "drive_caches",
            &format!("{drive_label} 应用与开发缓存"),
            "当前盘符中检测到的可再生缓存目录与过期临时文件，清理后软件可自动重建。",
            SafetyTier::Safe,
            CleanAction::Delete,
            true,
            false,
            false,
            None,
            cache_items,
        ));
    }

    emit(format!("正在汇总 {drive_label} 日志与崩溃转储…"), log_bytes);
    if log_bytes > 0 {
        categories.push(build_category(
            "drive_logs",
            &format!("{drive_label} 过期日志与转储文件"),
            "当前盘符中超过 7 天的大体积日志、崩溃转储（.dmp）与过期临时文件。",
            SafetyTier::Safe,
            CleanAction::Delete,
            true,
            false,
            false,
            None,
            vec![CleanupItem {
                id: format!("dlogs_{drive_label}"),
                name: format!("{drive_label} 过期日志与临时文件"),
                paths: log_paths.into_iter().map(|p| p.display().to_string()).collect(),
                size_bytes: log_bytes,
                file_count: log_count,
                detail: format!("{log_count} 个过期文件"),
                min_age_hours: None,
                whole_folder: false,
                default_checked: true,
                app_id: None,
            }],
        ));
    }

    let inst_total: u64 = installer_items.iter().map(|i| i.size_bytes).sum();
    emit(format!("正在检测 {drive_label} 旧安装包与镜像…"), inst_total);
    if !installer_items.is_empty() {
        categories.push(build_category(
            "drive_installers",
            &format!("{drive_label} 旧安装包与光盘镜像"),
            "当前盘符中存放超过 7 天的安装程序与 ISO 镜像，确认不再需要后可移入回收站。",
            SafetyTier::Review,
            CleanAction::Delete,
            false,
            false,
            false,
            None,
            installer_items,
        ));
    }

    let big_total: u64 = big_archive_items.iter().map(|i| i.size_bytes).sum();
    emit(format!("正在检测 {drive_label} 超大闲置归档…"), big_total);
    if !big_archive_items.is_empty() {
        categories.push(build_category(
            "drive_big_archives",
            &format!("{drive_label} 超大闲置压缩包"),
            "当前盘符中超过 500 MB 且 30 天未访问的压缩归档文件。",
            SafetyTier::Review,
            CleanAction::Delete,
            false,
            false,
            false,
            None,
            big_archive_items,
        ));
    }

    categories
}

/// 执行系统多维度垃圾、痕迹与无效文件扫描并回调实时进度（纯只读，不会删除任何文件）
fn scan_system_cleanup_categories_with_progress<F>(
    recycle_drive_root: Option<&str>,
    on_progress: F,
) -> Vec<CleanupCategory>
where
    F: Fn(CleanupScanProgress),
{
    let total_steps = 14usize;
    let mut step_index = 0usize;
    let mut found_bytes = 0u64;
    let mut emit = |title: &str, added: u64| {
        step_index += 1;
        found_bytes = found_bytes.saturating_add(added);
        on_progress(CleanupScanProgress {
            step_index,
            total_steps,
            step_title: title.to_string(),
            found_bytes,
        });
    };

    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let roaming = std::env::var("APPDATA").unwrap_or_default();
    let temp = std::env::var("TEMP").unwrap_or_default();
    let profile = std::env::var("USERPROFILE").unwrap_or_default();
    let program_data = std::env::var("ProgramData").unwrap_or_else(|_| r"C:\ProgramData".to_string());
    let win_dir = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".to_string());
    let sys_root = Path::new(&win_dir)
        .ancestors()
        .last()
        .unwrap_or_else(|| Path::new(r"C:\"))
        .to_path_buf();

    let protected = protected_migrated_sources();
    let running = running_process_names();
    let admin = is_admin();
    let downloads_dir = Path::new(&profile).join("Downloads");
    let download_files = collect_downloads_files(&downloads_dir);

    let mut categories = Vec::new();

    // 1. 回收站
    let (rb_size, rb_items) = query_recycle_bin(recycle_drive_root);
    emit("正在检查回收站…", rb_size);
    if rb_size > 0 {
        let rb_label = recycle_drive_root
            .map(|d| format!("{} 回收站", d.trim_end_matches('\\')))
            .unwrap_or_else(|| "Windows 回收站".to_string());
        let rb_path = recycle_drive_root
            .map(|d| d.to_string())
            .unwrap_or_else(|| "shell:RecycleBinFolder".to_string());
        categories.push(build_category(
            "recycle",
            "回收站",
            "已删除但仍占用磁盘空间的文件，清空后将无法恢复。",
            SafetyTier::Safe,
            CleanAction::EmptyRecycleBin,
            true,
            false,
            false,
            None,
            vec![CleanupItem {
                id: "recycle_bin".into(),
                name: rb_label,
                paths: vec![rb_path],
                size_bytes: rb_size,
                file_count: rb_items,
                detail: format!("{rb_items} 个项目"),
                min_age_hours: None,
                whole_folder: false,
                default_checked: true,
                app_id: None,
            }],
        ));
    }

    // 2. 用户临时文件（仅清理超过 24 小时未修改的文件）
    let mut temp_found = 0u64;
    if !temp.is_empty() {
        if let Some(item) = make_item(
            "user_temp",
            "用户临时文件 (Temp)",
            vec![PathBuf::from(&temp)],
            Some(24),
            true,
            &protected,
        ) {
            temp_found = item.size_bytes;
            categories.push(build_category(
                "temp",
                "临时文件",
                "应用程序遗留的超过 1 天的临时文件，需要时会自动重建。",
                SafetyTier::Safe,
                CleanAction::Delete,
                true,
                false,
                false,
                None,
                vec![item],
            ));
        }
    }
    emit("正在扫描临时文件…", temp_found);

    // 3. 浏览器缓存（含主流国际与国产 Chromium 浏览器，不影响书签/历史/密码/登录态）
    let chromium_browsers: Vec<(&str, &str, PathBuf)> = vec![
        ("chrome", "Google Chrome", Path::new(&local).join("Google").join("Chrome").join("User Data")),
        ("edge", "Microsoft Edge", Path::new(&local).join("Microsoft").join("Edge").join("User Data")),
        ("brave", "Brave 浏览器", Path::new(&local).join("BraveSoftware").join("Brave-Browser").join("User Data")),
        ("vivaldi", "Vivaldi", Path::new(&local).join("Vivaldi").join("User Data")),
        ("360chromex", "360 极速浏览器 X", Path::new(&local).join("360ChromeX").join("Chrome").join("User Data")),
        ("360chrome", "360 极速浏览器", Path::new(&local).join("360Chrome").join("Chrome").join("User Data")),
        ("360se", "360 安全浏览器", Path::new(&roaming).join("360se6").join("User Data")),
        ("qqbrowser", "QQ 浏览器", Path::new(&local).join("Tencent").join("QQBrowser").join("User Data")),
        ("quark_browser", "夸克浏览器", Path::new(&local).join("Quark").join("User Data")),
        ("sogou_browser", "搜狗高速浏览器", Path::new(&roaming).join("SogouExplorer").join("Webkit")),
    ];

    let mut browser_items = Vec::new();
    for (bid, bname, bpath) in &chromium_browsers {
        let caches = find_chromium_caches_under(bpath);
        if !caches.is_empty() {
            if let Some(item) = make_item(*bid, *bname, caches, None, true, &protected) {
                browser_items.push(item);
            }
        }
    }
    let firefox_cache_profiles = subdirs_of(&Path::new(&local).join("Mozilla").join("Firefox").join("Profiles"));
    let firefox_caches: Vec<PathBuf> = firefox_cache_profiles.into_iter().map(|p| p.join("cache2")).collect();
    if let Some(item) = make_item("firefox", "Mozilla Firefox", firefox_caches, None, true, &protected) {
        browser_items.push(item);
    }
    let mut opera_caches = find_chromium_caches_under(&Path::new(&roaming).join("Opera Software"));
    opera_caches.extend(find_chromium_caches_under(&Path::new(&local).join("Opera Software")));
    if let Some(item) = make_item("opera", "Opera / Opera GX", opera_caches, None, true, &protected) {
        browser_items.push(item);
    }
    let running_browsers = find_running_apps(
        &[
            ("chrome", "Chrome"),
            ("msedge", "Edge"),
            ("brave", "Brave"),
            ("vivaldi", "Vivaldi"),
            ("firefox", "Firefox"),
            ("opera", "Opera"),
            ("360chrome", "360 极速浏览器"),
            ("360chromex", "360 极速浏览器 X"),
            ("360se", "360 安全浏览器"),
            ("QQBrowser", "QQ 浏览器"),
            ("Quark", "夸克浏览器"),
            ("SogouExplorer", "搜狗浏览器"),
        ],
        &running,
    );
    if !browser_items.is_empty() {
        let note = make_running_note(running_browsers.clone());
        categories.push(build_category(
            "browser",
            "浏览器缓存",
            "网页图片与脚本缓存（不影响书签、历史、密码与登录状态）。",
            SafetyTier::Safe,
            CleanAction::Delete,
            true,
            false,
            false,
            note,
            browser_items,
        ));
    }
    emit(
        "正在扫描浏览器缓存…",
        categories.last().filter(|c| c.id == "browser").map_or(0, |c| c.total_bytes),
    );

    // 3.5 高频应用可再生缓存（严守安全红线：绝不触碰聊天记录、原图、文档与草稿）
    let docs_dir = Path::new(&profile).join("Documents");
    let mut wechat_caches = vec![
        Path::new(&roaming).join("Tencent").join("WeChat").join("log"),
        Path::new(&roaming).join("Tencent").join("WeChat").join("All Users").join("CefCache"),
        Path::new(&roaming).join("Tencent").join("xwechat").join("log"),
        Path::new(&roaming).join("Tencent").join("xwechat").join("cache"),
        Path::new(&local).join("Tencent").join("WeChat").join("Temp"),
    ];
    for acc_dir in subdirs_of(&docs_dir.join("WeChat Files")) {
        let name = acc_dir.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if name.eq_ignore_ascii_case("All Users") || name.eq_ignore_ascii_case("Applet") {
            continue;
        }
        wechat_caches.push(acc_dir.join("FileStorage").join("Cache"));
        wechat_caches.push(acc_dir.join("FileStorage").join("Temp"));
    }

    let mut qq_caches = vec![
        Path::new(&roaming).join("Tencent").join("QQ").join("Temp"),
        Path::new(&local).join("Tencent").join("QQ").join("Temp"),
        Path::new(&roaming).join("Tencent").join("QQ").join("Logs"),
    ];
    for acc_dir in subdirs_of(&docs_dir.join("Tencent Files")) {
        qq_caches.push(acc_dir.join("nt_qq").join("nt_data").join("Cache"));
        qq_caches.push(acc_dir.join("nt_qq").join("nt_data").join("Temp"));
        qq_caches.push(acc_dir.join("nt_qq").join("nt_data").join("Logs"));
    }

    let cn_app_targets: Vec<(&str, &str, Vec<PathBuf>)> = vec![
        ("wechat_cache", "微信可再生缓存与日志（不含聊天记录）", wechat_caches),
        ("qq_cache", "QQ / NTQQ 缓存与临时文件（不含聊天记录）", qq_caches),
        ("wxwork_cache", "企业微信缓存与日志", vec![
            Path::new(&roaming).join("Tencent").join("WXWork").join("Log"),
            Path::new(&local).join("Tencent").join("WXWork").join("Cache"),
        ]),
        ("dingtalk_cache", "钉钉缓存与日志", vec![
            Path::new(&roaming).join("DingTalk").join("Cache"),
            Path::new(&roaming).join("DingTalk").join("Code Cache"),
            Path::new(&roaming).join("DingTalk").join("GPUCache"),
            Path::new(&roaming).join("DingTalk").join("logs"),
        ]),
        ("feishu_cache", "飞书缓存与日志", vec![
            Path::new(&roaming).join("LarkShell").join("Cache"),
            Path::new(&roaming).join("LarkShell").join("Code Cache"),
            Path::new(&roaming).join("LarkShell").join("GPUCache"),
            Path::new(&roaming).join("LarkShell").join("logs"),
            Path::new(&local).join("Feishu").join("Cache"),
        ]),
        ("wps_cache", "WPS 缓存与更新日志（不含文档与备份）", vec![
            Path::new(&local).join("Kingsoft").join("WPS Office").join("cache"),
            Path::new(&local).join("Kingsoft").join("WPS Office").join("kcache"),
            Path::new(&local).join("Kingsoft").join("WPS Office").join("logs"),
            Path::new(&local).join("Kingsoft").join("WPS Office").join("update"),
            Path::new(&roaming).join("kingsoft").join("wps").join("cache"),
        ]),
        ("jianying_cache", "剪映专业版缓存（不含工程草稿）", vec![
            Path::new(&local).join("JianyingPro").join("User Data").join("Cache"),
        ]),
        ("cloudmusic_cache", "网易云音乐缓存", vec![
            Path::new(&local).join("NetEase").join("CloudMusic").join("Cache"),
            Path::new(&local).join("NetEase").join("CloudMusic").join("webdata").join("file"),
        ]),
        ("qqmusic_cache", "QQ 音乐缓存", vec![
            Path::new(&roaming).join("Tencent").join("QQMusic").join("Cache"),
            Path::new(&local).join("Tencent").join("QQMusic").join("Cache"),
        ]),
        ("baidunetdisk_cache", "百度网盘缓存与日志", vec![
            Path::new(&roaming).join("baidu").join("BaiduNetdisk").join("Cache"),
            Path::new(&roaming).join("baidu").join("BaiduNetdisk").join("Code Cache"),
            Path::new(&roaming).join("baidu").join("BaiduNetdisk").join("GPUCache"),
            Path::new(&roaming).join("baidu").join("BaiduNetdisk").join("logs"),
        ]),
        ("quarkdrive_cache", "夸克网盘网页缓存", vec![
            Path::new(&local).join("QuarkCloudDrive").join("User Data").join("Default").join("Cache"),
            Path::new(&local).join("QuarkCloudDrive").join("User Data").join("Default").join("Code Cache"),
            Path::new(&local).join("QuarkCloudDrive").join("User Data").join("Default").join("GPUCache"),
        ]),
    ];

    let mut cn_app_items = Vec::new();
    for (cid, cname, cpaths) in cn_app_targets {
        if let Some(item) = make_item(cid, cname, cpaths, None, true, &protected) {
            cn_app_items.push(item);
        }
    }
    if !cn_app_items.is_empty() {
        let note = make_running_note(find_running_apps(
            &[
                ("WeChat", "微信"),
                ("Weixin", "微信"),
                ("QQ", "QQ"),
                ("WXWork", "企业微信"),
                ("DingTalk", "钉钉"),
                ("Feishu", "飞书"),
                ("wps", "WPS"),
                ("JianyingPro", "剪映"),
                ("cloudmusic", "网易云音乐"),
                ("QQMusic", "QQ 音乐"),
                ("BaiduNetdisk", "百度网盘"),
                ("QuarkCloudDrive", "夸克网盘"),
            ],
            &running,
        ));
        categories.push(build_category(
            "cn_apps",
            "高频应用缓存",
            "微信、QQ、钉钉、WPS、剪映等软件的可再生缓存与日志（绝不碰聊天记录与个人文档）。",
            SafetyTier::Safe,
            CleanAction::Delete,
            true,
            false,
            false,
            note,
            cn_app_items,
        ));
    }
    emit(
        "正在扫描高频应用缓存…",
        categories.last().filter(|c| c.id == "cn_apps").map_or(0, |c| c.total_bytes),
    );

    // 4. 应用、开发工具与游戏启动器缓存
    let epic_base = Path::new(&local).join("EpicGamesLauncher").join("Saved");
    let epic_caches: Vec<PathBuf> = subdirs_of(&epic_base)
        .into_iter()
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.to_lowercase().starts_with("webcache"))
                .unwrap_or(false)
        })
        .collect();

    let mut jetbrains_caches = Vec::new();
    for jb_dir in subdirs_of(&Path::new(&local).join("JetBrains")) {
        jetbrains_caches.push(jb_dir.join("caches"));
        jetbrains_caches.push(jb_dir.join("log"));
    }

    let app_targets: Vec<(&str, &str, Vec<PathBuf>, bool)> = vec![
        ("discord", "Discord 缓存", vec![
            Path::new(&roaming).join("discord").join("Cache"),
            Path::new(&roaming).join("discord").join("Code Cache"),
            Path::new(&roaming).join("discord").join("GPUCache"),
        ], true),
        ("spotify", "Spotify 缓存", vec![
            Path::new(&local).join("Spotify").join("Storage"),
            Path::new(&local).join("Spotify").join("Data"),
        ], true),
        ("vscode", "VS Code 缓存", vec![
            Path::new(&roaming).join("Code").join("Cache"),
            Path::new(&roaming).join("Code").join("CachedData"),
            Path::new(&roaming).join("Code").join("Code Cache"),
            Path::new(&roaming).join("Code").join("GPUCache"),
        ], true),
        ("cursor_cache", "Cursor 编辑器缓存", vec![
            Path::new(&roaming).join("Cursor").join("Cache"),
            Path::new(&roaming).join("Cursor").join("CachedData"),
            Path::new(&roaming).join("Cursor").join("Code Cache"),
            Path::new(&roaming).join("Cursor").join("GPUCache"),
        ], true),
        ("windsurf_cache", "Windsurf 编辑器缓存", vec![
            Path::new(&roaming).join("Windsurf").join("Cache"),
            Path::new(&roaming).join("Windsurf").join("CachedData"),
            Path::new(&roaming).join("Windsurf").join("Code Cache"),
            Path::new(&roaming).join("Windsurf").join("GPUCache"),
        ], true),
        ("trae_cache", "Trae 编辑器缓存", vec![
            Path::new(&roaming).join("Trae").join("Cache"),
            Path::new(&roaming).join("Trae").join("CachedData"),
            Path::new(&roaming).join("Trae").join("Code Cache"),
            Path::new(&roaming).join("Trae").join("GPUCache"),
        ], true),
        ("jetbrains_cache", "JetBrains IDE 缓存与日志", jetbrains_caches, true),
        ("slack", "Slack 缓存", vec![
            Path::new(&roaming).join("Slack").join("Cache"),
            Path::new(&roaming).join("Slack").join("Code Cache"),
        ], true),
        ("teams", "Microsoft Teams 缓存", vec![
            Path::new(&roaming).join("Microsoft").join("Teams").join("Cache"),
            Path::new(&roaming).join("Microsoft").join("Teams").join("Code Cache"),
            Path::new(&local).join("Packages").join("MSTeams_8wekyb3d8bbwe").join("LocalCache").join("Microsoft").join("MSTeams").join("EBWebView").join("Default").join("Cache"),
        ], true),
        ("npm", "npm 缓存", vec![Path::new(&local).join("npm-cache")], true),
        ("pnpm", "pnpm 元数据缓存", vec![
            Path::new(&local).join("pnpm-cache"),
            Path::new(&local).join("pnpm").join("metadata-cache"),
        ], true),
        ("pip", "pip 缓存", vec![Path::new(&local).join("pip").join("cache")], true),
        ("uv_cache", "uv (Python) 缓存", vec![Path::new(&local).join("uv").join("cache")], true),
        ("yarn", "Yarn 缓存", vec![Path::new(&local).join("Yarn").join("Cache")], true),
        ("cargo_cache", "Cargo 下载包缓存", vec![Path::new(&profile).join(".cargo").join("registry").join("cache")], true),
        ("nuget", "NuGet 包缓存", vec![Path::new(&profile).join(".nuget").join("packages")], true),
        // Gradle 缓存通常较大但清理后下次构建需要重新下载，默认不勾选
        ("gradle_cache", "Gradle 构建缓存", vec![Path::new(&profile).join(".gradle").join("caches")], false),
        ("steam_cache", "Steam 网页缓存", vec![Path::new(&local).join("Steam").join("htmlcache")], true),
        ("epic_cache", "Epic Games 启动器缓存", epic_caches, true),
        ("battlenet_cache", "Battle.net 缓存", vec![
            Path::new(&local).join("Battle.net").join("BrowserCaches"),
            Path::new(&program_data).join("Battle.net").join("Agent").join("data"),
        ], true),
        ("ea_cache", "EA app 缓存", vec![Path::new(&local).join("Electronic Arts").join("EA Desktop").join("CEF")], true),
        ("ubisoft_cache", "Ubisoft Connect 缓存", vec![Path::new(&local).join("Ubisoft Game Launcher").join("cache")], true),
        ("riot_cache", "Riot Client 缓存", vec![Path::new(&local).join("Riot Games").join("Riot Client").join("Data")], true),
        ("gog_cache", "GOG Galaxy 缓存", vec![Path::new(&local).join("GOG.com").join("Galaxy").join("webcache")], true),
    ];
    let mut app_items = Vec::new();
    for (aid, aname, apaths, def_checked) in app_targets {
        if let Some(item) = make_item(aid, aname, apaths, None, def_checked, &protected) {
            app_items.push(item);
        }
    }
    if !app_items.is_empty() {
        let note = make_running_note(find_running_apps(
            &[
                ("Discord", "Discord"),
                ("Spotify", "Spotify"),
                ("Code", "VS Code"),
                ("Cursor", "Cursor"),
                ("Windsurf", "Windsurf"),
                ("Trae", "Trae"),
                ("Slack", "Slack"),
                ("ms-teams", "Teams"),
                ("Teams", "Teams"),
                ("steam", "Steam"),
                ("EpicGamesLauncher", "Epic Games"),
                ("Battle.net", "Battle.net"),
                ("EADesktop", "EA app"),
            ],
            &running,
        ));
        categories.push(build_category(
            "apps",
            "应用与游戏启动器缓存",
            "常见客户端、开发包管理器及游戏平台缓存，删除后可安全重建。",
            SafetyTier::Safe,
            CleanAction::Delete,
            true,
            false,
            false,
            note,
            app_items,
        ));
    }
    emit(
        "正在扫描应用与游戏平台缓存…",
        categories.last().filter(|c| c.id == "apps").map_or(0, |c| c.total_bytes),
    );

    // 5. GPU 着色器缓存（安全，默认不勾选）
    let mut shader_items = Vec::new();
    for (sid, sname, spaths) in [
        ("nv_shader", "NVIDIA 着色器缓存", vec![Path::new(&local).join("NVIDIA").join("DXCache"), Path::new(&local).join("NVIDIA").join("GLCache")]),
        ("amd_shader", "AMD 着色器缓存", vec![Path::new(&local).join("AMD").join("DxCache"), Path::new(&local).join("AMD").join("GLCache")]),
        ("intel_shader", "Intel 着色器缓存", vec![Path::new(&local).join("Intel").join("ShaderCache")]),
        ("dx_shader", "DirectX 着色器缓存", vec![Path::new(&local).join("D3DSCache")]),
    ] {
        if let Some(item) = make_item(sid, sname, spaths, None, false, &protected) {
            shader_items.push(item);
        }
    }
    if !shader_items.is_empty() {
        categories.push(build_category(
            "shaders",
            "GPU 着色器缓存",
            "显卡编译的游戏着色器缓存，清理安全但部分游戏下次启动时会重新编译。",
            SafetyTier::Safe,
            CleanAction::Delete,
            false,
            false,
            false,
            None,
            shader_items,
        ));
    }
    emit(
        "正在扫描显卡着色器缓存…",
        categories.last().filter(|c| c.id == "shaders").map_or(0, |c| c.total_bytes),
    );

    // 6. 崩溃转储与错误报告
    let mut crash_items = Vec::new();
    for (cid, cname, cpaths) in [
        ("crash_dumps", "应用崩溃转储 (CrashDumps)", vec![Path::new(&local).join("CrashDumps")]),
        ("wer", "Windows 错误报告 (WER)", vec![Path::new(&local).join("Microsoft").join("Windows").join("WER")]),
    ] {
        if let Some(item) = make_item(cid, cname, cpaths, None, true, &protected) {
            crash_items.push(item);
        }
    }
    if !crash_items.is_empty() {
        categories.push(build_category(
            "crash",
            "崩溃转储与报告",
            "软件崩溃时生成的诊断转储文件，通常不再需要。",
            SafetyTier::Safe,
            CleanAction::Delete,
            true,
            false,
            false,
            None,
            crash_items,
        ));
    }
    emit(
        "正在扫描崩溃转储与 Windows 更新缓存…",
        categories.last().filter(|c| c.id == "crash").map_or(0, |c| c.total_bytes),
    );

    // 6.5 资源管理器缩略图与图标缓存（安全可再生）
    let explorer_dir = Path::new(&local).join("Microsoft").join("Windows").join("Explorer");
    let thumb_files = matching_files_in_dir(&explorer_dir, |n| {
        (n.starts_with("thumbcache_") || n.starts_with("iconcache_")) && n.ends_with(".db")
    });
    let mut explorer_cache_bytes = 0u64;
    if let Some(item) = make_item(
        "thumb_icon_cache",
        "缩略图与图标缓存 (thumbcache / iconcache)",
        thumb_files,
        None,
        true,
        &protected,
    ) {
        explorer_cache_bytes = item.size_bytes;
        categories.push(build_category(
            "explorer_cache",
            "缩略图与图标缓存",
            "Windows 资源管理器生成的图片/视频缩略图缓存，清理后按需自动重建（正在占用的少量文件会自动跳过）。",
            SafetyTier::Safe,
            CleanAction::Delete,
            true,
            false,
            false,
            None,
            vec![item],
        ));
    }
    emit("正在扫描缩略图与图标缓存…", explorer_cache_bytes);

    // 7. Windows 系统级更新残留、系统日志与转储（需要管理员权限）
    if !admin {
        categories.push(build_category(
            "windows",
            "Windows 更新与系统残留",
            "Windows 更新下载缓存、传递优化缓存、CBS/DISM 系统日志、系统 Temp 与蓝屏转储。",
            SafetyTier::Safe,
            CleanAction::Delete,
            false,
            true,
            true,
            Some("需要管理员权限才能扫描与清理，点击“以管理员身份重启”即可解锁。".into()),
            Vec::new(),
        ));
    } else {
        let mut win_items = Vec::new();
        for (wid, wname, wpaths, age) in [
            ("wu_download", "Windows 更新下载缓存", vec![Path::new(&win_dir).join("SoftwareDistribution").join("Download")], None),
            ("delivery_opt", "传递优化缓存", vec![Path::new(&win_dir).join("ServiceProfiles").join("NetworkService").join("AppData").join("Local").join("Microsoft").join("Windows").join("DeliveryOptimization").join("Cache")], None),
            ("win_logs", "Windows 更新与维护日志 (CBS / DISM)", vec![
                Path::new(&win_dir).join("Logs").join("CBS"),
                Path::new(&win_dir).join("Logs").join("DISM"),
            ], Some(24)),
            ("win_temp", "Windows 系统临时目录", vec![Path::new(&win_dir).join("Temp")], Some(24)),
            ("sys_dumps", "系统崩溃转储与错误报告", vec![
                Path::new(&win_dir).join("Minidump"),
                Path::new(&win_dir).join("MEMORY.DMP"),
                Path::new(&program_data).join("Microsoft").join("Windows").join("WER").join("ReportArchive"),
                Path::new(&program_data).join("Microsoft").join("Windows").join("WER").join("ReportQueue"),
            ], None),
        ] {
            if let Some(item) = make_item(wid, wname, wpaths, age, true, &protected) {
                win_items.push(item);
            }
        }
        if !win_items.is_empty() {
            categories.push(build_category(
                "windows",
                "Windows 更新与系统残留",
                "已安装更新留下的下载缓存、传递优化文件与系统转储。",
                SafetyTier::Safe,
                CleanAction::Delete,
                true,
                true,
                false,
                None,
                win_items,
            ));
        }
    }

    // 8. 下载目录旧安装包（根目录散落且 > 7 天）
    let installer_exts = ["exe", "msi", "msix", "msixbundle", "appx", "appxbundle"];
    let installer_cutoff = SystemTime::now().checked_sub(Duration::from_secs(7 * 86400));
    let dl_norm = trim_trailing_sep(&downloads_dir.to_string_lossy()).to_lowercase();
    let mut installer_items = Vec::new();
    for (path, meta) in &download_files {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        if !installer_exts.contains(&ext.as_str()) {
            continue;
        }
        let parent_norm = path
            .parent()
            .map(|p| trim_trailing_sep(&p.to_string_lossy()).to_lowercase())
            .unwrap_or_default();
        // 只匹配 Downloads 根目录的散落安装包，避免误判解压后的便携软件
        if parent_norm != dl_norm {
            continue;
        }
        let t = touched_time(meta);
        if let Some(c) = installer_cutoff {
            if t > c {
                continue;
            }
        }
        let days = SystemTime::now()
            .duration_since(t)
            .map(|d| d.as_secs() / 86400)
            .unwrap_or(7);
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("安装包").to_string();
        installer_items.push(CleanupItem {
            id: format!("inst_{name}"),
            name,
            paths: vec![path.display().to_string()],
            size_bytes: meta.len(),
            file_count: 1,
            detail: format!("{days} 天前下载"),
            min_age_hours: None,
            whole_folder: false,
            default_checked: false,
            app_id: None,
        });
    }
    if !installer_items.is_empty() {
        categories.push(build_category(
            "installers",
            "下载目录旧安装包",
            "位于 Downloads 根目录且超过 7 天的安装程序，请确认不再需要后清理。",
            SafetyTier::Review,
            CleanAction::Delete,
            false,
            false,
            false,
            None,
            installer_items,
        ));
    }

    // 9. 下载目录大文件（>= 250 MB 且 30 天未动，非安装包）
    let big_cutoff = SystemTime::now().checked_sub(Duration::from_secs(30 * 86400));
    let mut big_dl_items = Vec::new();
    for (path, meta) in &download_files {
        if meta.len() < 250 * 1024 * 1024 {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        if installer_exts.contains(&ext.as_str()) {
            continue;
        }
        let mut t = touched_time(meta);
        if let Ok(atime) = meta.accessed() {
            if atime > t {
                t = atime;
            }
        }
        if let Some(c) = big_cutoff {
            if t > c {
                continue;
            }
        }
        let days = SystemTime::now()
            .duration_since(t)
            .map(|d| d.as_secs() / 86400)
            .unwrap_or(30);
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("大文件").to_string();
        big_dl_items.push(CleanupItem {
            id: format!("bigdl_{}", path.display()),
            name,
            paths: vec![path.display().to_string()],
            size_bytes: meta.len(),
            file_count: 1,
            detail: format!("{days} 天未动"),
            min_age_hours: None,
            whole_folder: false,
            default_checked: false,
            app_id: None,
        });
    }
    if !big_dl_items.is_empty() {
        categories.push(build_category(
            "downloads",
            "长期未动的大下载文件",
            "下载目录中超过 250 MB 且 30 天未访问的文件，可选择移入回收站。",
            SafetyTier::Review,
            CleanAction::Delete,
            false,
            false,
            false,
            None,
            big_dl_items,
        ));
    }
    emit("正在扫描下载目录与旧安装包…", 0);

    // 10. 久未玩的 Steam 游戏（>= 1 GB，60 天未游玩，安全调用 Steam 卸载）
    let steam_items: Vec<CleanupItem> = dormant_steam_games()
        .into_iter()
        .map(|(g, idle_days)| CleanupItem {
            id: format!("steam_{}", g.app_id),
            name: g.name,
            paths: vec![g.install_path.display().to_string()],
            size_bytes: g.size_bytes,
            file_count: 1,
            detail: match idle_days {
                Some(d) => format!("上次游玩：{d} 天前"),
                None => "从未游玩".into(),
            },
            min_age_hours: None,
            whole_folder: false,
            default_checked: false,
            app_id: Some(g.app_id),
        })
        .collect();
    if !steam_items.is_empty() {
        categories.push(build_category(
            "games",
            "久未游玩的 Steam 游戏",
            "超过 2 个月未启动的游戏（点击卸载将唤起 Steam 安全卸载，不直接硬删）。",
            SafetyTier::Review,
            CleanAction::ExternalOnly,
            false,
            false,
            false,
            None,
            steam_items,
        ));
    }
    emit("正在解析 Steam 游戏库…", 0);

    // 11. Windows.old 系统升级备份
    let win_old = sys_root.join("Windows.old");
    if win_old.exists() && !is_reparse_point(&win_old) {
        let (size_bytes, file_count) = measure_path(&win_old, None);
        if size_bytes > 0 {
            categories.push(build_category(
                "winold",
                "Windows.old 旧系统备份",
                "系统大版本升级后留下的回滚文件，建议通过 Windows 自带磁盘清理安全移除。",
                SafetyTier::Review,
                CleanAction::ExternalOnly,
                false,
                true,
                false,
                None,
                vec![CleanupItem {
                    id: "win_old".into(),
                    name: "Windows.old".into(),
                    paths: vec![win_old.display().to_string()],
                    size_bytes,
                    file_count,
                    detail: format!("{file_count} 个文件"),
                    min_age_hours: None,
                    whole_folder: false,
                    default_checked: false,
                    app_id: None,
                }],
            ));
        }
    }

    // 12. 休眠文件 hiberfil.sys（通过 powercfg 安全开关）
    let hiberfil = sys_root.join("hiberfil.sys");
    if let Ok(meta) = fs::symlink_metadata(&hiberfil) {
        if meta.len() > 0 {
            categories.push(build_category(
                "hibernation",
                "休眠文件 (hiberfil.sys)",
                "Windows 休眠与快速启动保留的隐藏镜像文件，可通过 powercfg 安全关闭或重新开启。",
                SafetyTier::Review,
                CleanAction::ExternalOnly,
                false,
                true,
                false,
                None,
                vec![CleanupItem {
                    id: "hiberfil".into(),
                    name: "hiberfil.sys".into(),
                    paths: vec![hiberfil.display().to_string()],
                    size_bytes: meta.len(),
                    file_count: 1,
                    detail: "可通过 Windows 电源命令安全关闭".into(),
                    min_age_hours: None,
                    whole_folder: false,
                    default_checked: false,
                    app_id: None,
                }],
            ));
        }
    }
    emit("正在比对注册表检测 AppData 残留…", 0);

    // 13. 已卸载软件残留 AppData 目录（>= 50 MB 且 90 天未动，对比注册表）
    let leftover_items: Vec<CleanupItem> = find_leftovers(&protected)
        .into_iter()
        .map(|l| CleanupItem {
            id: format!("leftover_{}_{}", l.parent_label, l.name),
            name: l.name,
            paths: vec![l.path.display().to_string()],
            size_bytes: l.size_bytes,
            file_count: l.file_count,
            detail: format!("AppData\\{} · {} 天未改动", l.parent_label, l.idle_days),
            min_age_hours: None,
            whole_folder: true,
            default_checked: false,
            app_id: None,
        })
        .collect();
    if !leftover_items.is_empty() {
        categories.push(build_category(
            "leftovers",
            "疑似已卸载软件残留",
            "在注册表/程序目录中未匹配到对应软件，且超过 3 个月未修改的 AppData 目录（请确认后勾选）。",
            SafetyTier::Review,
            CleanAction::Delete,
            false,
            false,
            false,
            None,
            leftover_items,
        ));
    }

    // 13.5 系统使用痕迹（默认不勾选，按需清理）
    let recent_dir = Path::new(&roaming).join("Microsoft").join("Windows").join("Recent");
    let recent_lnks = matching_files_in_dir(&recent_dir, |n| n.ends_with(".lnk"));
    let auto_dest_dir = recent_dir.join("AutomaticDestinations");

    let mut trace_items = Vec::new();
    if let Some(mut item) = make_item(
        "recent_docs",
        "最近打开的文档与文件夹记录 (Recent)",
        recent_lnks,
        None,
        false,
        &protected,
    ) {
        item.detail = format!("{} 条历史快捷方式（不删原文件）", item.file_count);
        trace_items.push(item);
    }
    if let Some(mut item) = make_item(
        "jump_lists",
        "任务栏与资源管理器跳转列表",
        vec![auto_dest_dir],
        None,
        false,
        &protected,
    ) {
        item.detail = format!("{} 个记录文件（保留手动固定项）", item.file_count);
        trace_items.push(item);
    }
    let trace_bytes: u64 = trace_items.iter().map(|i| i.size_bytes).sum();
    if !trace_items.is_empty() {
        categories.push(build_category(
            "usage_traces",
            "系统使用痕迹",
            "Windows 最近打开的文件历史与任务栏自动跳转列表，仅清除访问记录，不影响原文件与手动固定项。",
            SafetyTier::Review,
            CleanAction::Delete,
            false,
            false,
            false,
            None,
            trace_items,
        ));
    }
    emit("正在扫描系统使用痕迹…", trace_bytes);

    // 13.6 浏览器浏览记录与隐私痕迹（严格拆分历史/Cookies/表单，绝不碰书签与已保存密码，默认全不勾选）
    let mut history_paths = Vec::new();
    let mut cookies_paths = Vec::new();
    let mut autofill_paths = Vec::new();

    let mut all_chromium_roots: Vec<PathBuf> =
        chromium_browsers.iter().map(|(_, _, p)| p.clone()).collect();
    all_chromium_roots.push(Path::new(&roaming).join("Opera Software").join("Opera Stable"));
    all_chromium_roots.push(Path::new(&roaming).join("Opera Software").join("Opera GX Stable"));

    for root in &all_chromium_roots {
        let mut profiles = find_chromium_profiles(root);
        // Opera 等单 Profile 目录直接把 History/Preferences 放在根目录
        if profiles.is_empty() && root.join("History").exists() && !is_reparse_point(root) {
            profiles.push(root.clone());
        }
        for prof in profiles {
            for f in ["History", "History-journal", "Visited Links", "Top Sites", "Top Sites-journal"] {
                history_paths.push(prof.join(f));
            }
            for f in [
                r"Network\Cookies",
                r"Network\Cookies-journal",
                "Cookies",
                "Cookies-journal",
                "Session Storage",
            ] {
                cookies_paths.push(prof.join(f));
            }
            // NOTE: 仅清理表单自动填充 Web Data，严禁触碰 Login Data（已保存密码）与 Bookmarks（书签）
            for f in ["Web Data", "Web Data-journal"] {
                autofill_paths.push(prof.join(f));
            }
        }
    }

    // Firefox 隐私文件（NOTE: 严禁删除 places.sqlite，因为 Firefox 将书签与历史存在同一数据库）
    let firefox_roaming_profiles =
        subdirs_of(&Path::new(&roaming).join("Mozilla").join("Firefox").join("Profiles"));
    for prof in firefox_roaming_profiles {
        for f in ["cookies.sqlite", "cookies.sqlite-wal", "cookies.sqlite-shm"] {
            cookies_paths.push(prof.join(f));
        }
        autofill_paths.push(prof.join("formhistory.sqlite"));
    }

    let mut privacy_items = Vec::new();
    if let Some(mut item) = make_item(
        "browser_history",
        "浏览历史与下载记录（不含书签）",
        history_paths,
        None,
        false,
        &protected,
    ) {
        item.detail = format!("{} 个历史记录文件", item.file_count);
        privacy_items.push(item);
    }
    if let Some(mut item) = make_item(
        "browser_cookies",
        "Cookies 与站点会话（清理后网站需重新登录）",
        cookies_paths,
        None,
        false,
        &protected,
    ) {
        item.detail = format!("{} 个站点会话文件", item.file_count);
        privacy_items.push(item);
    }
    if let Some(mut item) = make_item(
        "browser_autofill",
        "表单自动填充记录（不含已保存密码）",
        autofill_paths,
        None,
        false,
        &protected,
    ) {
        item.detail = format!("{} 个自动填充文件", item.file_count);
        privacy_items.push(item);
    }
    let privacy_bytes: u64 = privacy_items.iter().map(|i| i.size_bytes).sum();
    if !privacy_items.is_empty() {
        let note = if !running_browsers.is_empty() {
            Some(format!(
                "{} 正在运行，请先关闭浏览器再清理浏览记录与 Cookies，否则被占用的记录文件会被跳过。",
                running_browsers.join("、")
            ))
        } else {
            Some("已自动排除书签与已保存密码（Firefox 历史因与书签同库亦已跳过）。".into())
        };
        categories.push(build_category(
            "browser_privacy",
            "浏览器浏览记录与隐私",
            "按需清理浏览器历史、Cookies 或表单记录（默认不勾选，请谨慎选择）。",
            SafetyTier::Review,
            CleanAction::Delete,
            false,
            false,
            false,
            note,
            privacy_items,
        ));
    }
    emit("正在扫描浏览器浏览记录与隐私痕迹…", privacy_bytes);

    // 13.7 失效快捷方式（死链 `.lnk`，已自动排除 UWP/网络路径/离线盘符）
    let broken_items: Vec<CleanupItem> = find_broken_shortcuts(&protected)
        .into_iter()
        .map(|s| CleanupItem {
            id: format!("lnk_{}", s.lnk_path.display()),
            name: format!("{} ({})", s.display_name, s.location_label),
            paths: vec![s.lnk_path.display().to_string()],
            size_bytes: s.size_bytes,
            file_count: 1,
            detail: format!("目标已失效：{}", s.missing_target),
            min_age_hours: None,
            whole_folder: false,
            default_checked: false,
            app_id: None,
        })
        .collect();
    let broken_bytes: u64 = broken_items.iter().map(|i| i.size_bytes).sum();
    if !broken_items.is_empty() {
        categories.push(build_category(
            "broken_shortcuts",
            "失效快捷方式（无效文件）",
            "桌面、开始菜单与任务栏中指向已不存在程序的死链快捷方式（已自动排除离线盘符与商店应用）。",
            SafetyTier::Review,
            CleanAction::Delete,
            false,
            false,
            false,
            None,
            broken_items,
        ));
    }
    emit("正在检测桌面与开始菜单失效快捷方式…", broken_bytes);

    categories
}

/// 空间地图全盘并行扫描（跳过重解析点，并自动标注已迁移目录）
pub fn scan_space_map(root_raw: &str, cancel: &AtomicBool) -> SpaceScanResult {
    let root_path = PathBuf::from(root_raw);
    let total_files = AtomicU64::new(0);
    let total_bytes = AtomicU64::new(0);
    let big_floor = AtomicU64::new(50 * 1024 * 1024);
    let big_files: Mutex<Vec<BigFile>> = Mutex::new(Vec::new());

    let migrated_map: std::collections::HashMap<String, MigratedBadge> = load_migrations()
        .into_iter()
        .map(|r| {
            (
                trim_trailing_sep(&r.source_path).to_lowercase(),
                MigratedBadge {
                    target_path: r.target_path,
                    saved_bytes: r.size_bytes,
                    status: r.status,
                },
            )
        })
        .collect();

    fn walk_node(
        path: &Path,
        depth: usize,
        cancel: &AtomicBool,
        total_files: &AtomicU64,
        total_bytes: &AtomicU64,
        big_floor: &AtomicU64,
        big_files: &Mutex<Vec<BigFile>>,
        migrated_map: &std::collections::HashMap<String, MigratedBadge>,
    ) -> SpaceNode {
        let name = if depth == 0 {
            path.display().to_string()
        } else {
            path.file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_string()
        };
        let full_path = trim_trailing_sep(&path.to_string_lossy());
        let migrated = migrated_map.get(&full_path.to_lowercase()).cloned();
        let cls = if depth <= 5 {
            classify_path(&full_path)
        } else {
            crate::core::migrator::PathClassification {
                path: full_path.clone(),
                level: MigrationRiskLevel::Recommended,
                badge: "安全可迁移".into(),
                reason: "普通深层目录，关闭占用程序后可安全迁移".into(),
            }
        };

        if cancel.load(Ordering::Relaxed) {
            return SpaceNode {
                name,
                full_path,
                size_bytes: 0,
                file_count: 0,
                is_reparse_point: false,
                risk_level: cls.level,
                risk_badge: cls.badge,
                risk_reason: cls.reason,
                migrated,
                children: Vec::new(),
            };
        }

        if depth > 0 && is_reparse_point(path) {
            return SpaceNode {
                name,
                full_path,
                size_bytes: 0,
                file_count: 0,
                is_reparse_point: true,
                risk_level: MigrationRiskLevel::Forbidden,
                risk_badge: "已是连接".into(),
                risk_reason: "该目录已是连接/目录联接".into(),
                migrated,
                children: Vec::new(),
            };
        }

        let mut dirs = Vec::new();
        let mut file_bytes = 0u64;
        let mut file_count = 0u64;

        if let Ok(entries) = fs::read_dir(path) {
            for entry in entries.filter_map(|e| e.ok()) {
                let p = entry.path();
                let Ok(ft) = entry.file_type() else {
                    continue;
                };
                if ft.is_dir() {
                    dirs.push(p);
                } else if ft.is_file() {
                    if let Ok(meta) = entry.metadata() {
                        let len = meta.len();
                        file_bytes = file_bytes.saturating_add(len);
                        file_count = file_count.saturating_add(1);
                        if len > big_floor.load(Ordering::Relaxed) {
                            let mut guard = big_files.lock().unwrap();
                            guard.push(BigFile {
                                full_path: p.display().to_string(),
                                size_bytes: len,
                            });
                            if guard.len() > 80 {
                                guard.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
                                guard.truncate(40);
                                big_floor.store(guard.last().unwrap().size_bytes, Ordering::Relaxed);
                            }
                        }
                    }
                }
            }
        }

        total_files.fetch_add(file_count, Ordering::Relaxed);
        total_bytes.fetch_add(file_bytes, Ordering::Relaxed);

        let mut children: Vec<SpaceNode> = if depth < 3 && dirs.len() > 1 {
            dirs.par_iter()
                .map(|d| {
                    walk_node(
                        d,
                        depth + 1,
                        cancel,
                        total_files,
                        total_bytes,
                        big_floor,
                        big_files,
                        migrated_map,
                    )
                })
                .collect()
        } else {
            dirs.iter()
                .map(|d| {
                    walk_node(
                        d,
                        depth + 1,
                        cancel,
                        total_files,
                        total_bytes,
                        big_floor,
                        big_files,
                        migrated_map,
                    )
                })
                .collect()
        };

        children.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        let size_bytes = children
            .iter()
            .fold(file_bytes, |acc, c| acc.saturating_add(c.size_bytes));

        // NOTE: 自底向上传播危险状态——如果子树中包含禁止迁移目录或已有连接，
        // 则父级目录绝不可标为“安全可迁移”，必须提示用户展开进入下级挑选真正安全的子目录。
        let has_forbidden_child = children
            .iter()
            .any(|c| c.is_reparse_point || c.risk_level == MigrationRiskLevel::Forbidden);

        let (risk_level, risk_badge, risk_reason) =
            if cls.level != MigrationRiskLevel::Forbidden && has_forbidden_child {
                (
                    MigrationRiskLevel::Forbidden,
                    "含禁移子项".to_string(),
                    "内部包含受保护目录或已有连接，请点开进入下级，只迁移真正安全的子目录".to_string(),
                )
            } else {
                (cls.level, cls.badge, cls.reason)
            };

        if depth >= 2 && children.len() > 30 {
            children.truncate(30);
        }

        SpaceNode {
            name,
            full_path,
            size_bytes,
            file_count,
            is_reparse_point: false,
            risk_level,
            risk_badge,
            risk_reason,
            migrated,
            children,
        }
    }

    let root = walk_node(
        &root_path,
        0,
        cancel,
        &total_files,
        &total_bytes,
        &big_floor,
        &big_files,
        &migrated_map,
    );

    let mut top_big = big_files.into_inner().unwrap();
    top_big.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    top_big.truncate(40);

    SpaceScanResult {
        root,
        total_files: total_files.load(Ordering::Relaxed),
        total_bytes: total_bytes.load(Ordering::Relaxed),
        big_files: top_big,
    }
}
