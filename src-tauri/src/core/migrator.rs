//! 目录原子迁移器（6 步状态机 + 风险分级 + 占用检测 + 崩溃恢复 + 25+ 高频预设）

use std::collections::HashSet;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::Utc;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use walkdir::WalkDir;
use windows_sys::Win32::System::RestartManager::{
    RmEndSession, RmGetList, RmRegisterResources, RmStartSession, CCH_RM_SESSION_KEY,
    RM_PROCESS_INFO,
};

use crate::core::error::{RoomError, RoomResult};
use crate::core::junction::{create_junction, has_reparse_ancestor, inspect_link, remove_junction_only, LinkType};
use crate::core::registry::{
    app_data_dir, load_journal, load_migrations, remove_journal_entry, remove_migration,
    save_journal_entry, upsert_migration, JournalEntry, JournalState, MigrationRecord,
    MigrationStatus,
};
use crate::core::safe_fs::{
    disk_space, extract_volume_root, is_inside, is_reparse_point, long_path, to_wide_null,
    trim_trailing_sep, volume_filesystem_name,
};

const MAX_RM_FILES: usize = 2000;
const MIN_BUFFER_BYTES: u64 = 256 * 1024 * 1024;
const ERROR_MORE_DATA: u32 = 234;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MigrationRiskLevel {
    Recommended,
    Caution,
    Forbidden,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PathClassification {
    pub path: String,
    pub level: MigrationRiskLevel,
    pub badge: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessLockInfo {
    pub pid: u32,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrecheckReport {
    pub source_path: String,
    pub target_path: String,
    pub can_proceed: bool,
    pub blocking_reasons: Vec<String>,
    pub warnings: Vec<String>,
    pub size_bytes: u64,
    pub file_count: u64,
    pub needed_space_bytes: u64,
    pub target_free_bytes: u64,
    pub child_reparse_points: Vec<String>,
    pub locked_by: Vec<ProcessLockInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrationProgress {
    pub task_id: String,
    pub stage: String,
    pub copied_bytes: u64,
    pub total_bytes: u64,
    pub copied_files: u64,
    pub total_files: u64,
    pub current_file: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrationPreset {
    pub id: String,
    pub category: String,
    pub label: String,
    pub description: String,
    pub path: String,
    pub exists: bool,
    pub is_already_migrated: bool,
    pub risk_level: MigrationRiskLevel,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tip: Option<String>,
    pub size_bytes: u64,
    pub file_count: u64,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RecoveryAction {
    Rollback,
    Finish,
}

/// 收集所有严禁被迁移或被连带迁移的受保护目录（规范化小写路径 + 说明）
fn forbidden_protected_entries() -> Vec<(String, &'static str)> {
    let mut entries: Vec<(String, &'static str)> = Vec::new();
    for (env_key, desc) in [
        ("SystemRoot", "Windows 系统核心目录"),
        ("ProgramFiles", "Program Files 安装目录"),
        ("ProgramFiles(x86)", "Program Files (x86) 安装目录"),
    ] {
        if let Ok(val) = std::env::var(env_key) {
            entries.push((trim_trailing_sep(&val).to_lowercase(), desc));
        }
    }
    if let Ok(pd) = std::env::var("ProgramData") {
        let ms = Path::new(&pd).join("Microsoft");
        entries.push((
            trim_trailing_sep(&ms.to_string_lossy()).to_lowercase(),
            "ProgramData\\Microsoft 系统数据目录",
        ));
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let pkgs = Path::new(&local).join("Packages");
        entries.push((
            trim_trailing_sep(&pkgs.to_string_lossy()).to_lowercase(),
            "UWP/商店应用沙盒目录 (Packages)",
        ));
        let docker_wsl = Path::new(&local).join("Docker").join("wsl");
        entries.push((
            trim_trailing_sep(&docker_wsl.to_string_lossy()).to_lowercase(),
            "Docker WSL 虚拟盘（请使用 Docker 设置迁移）",
        ));
    }
    for special in ["Recovery", "System Volume Information", "$Recycle.Bin", "Boot", "PerfLogs"] {
        let sp = Path::new("C:\\").join(special);
        entries.push((
            trim_trailing_sep(&sp.to_string_lossy()).to_lowercase(),
            "Windows 系统保留目录",
        ));
    }
    entries.push((
        trim_trailing_sep(&app_data_dir().to_string_lossy()).to_lowercase(),
        "CizhenyuClean 自身数据目录",
    ));
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            entries.push((
                trim_trailing_sep(&dir.to_string_lossy()).to_lowercase(),
                "CizhenyuClean 自身安装目录",
            ));
        }
    }
    entries
}

/// 高危不可迁移路径检查（双向：既拦截位于禁区内部，也拦截包含禁区的父级/祖先目录）
fn is_forbidden_source(path: &Path) -> Option<String> {
    let norm = trim_trailing_sep(&path.to_string_lossy()).to_lowercase();
    if norm.len() <= 3 {
        return Some("盘符根目录不可迁移，移动将导致系统崩溃".into());
    }

    let protected = forbidden_protected_entries();

    // 1. 正向拦截：当前路径本身就是受保护目录，或位于受保护目录内部
    for (prefix, desc) in &protected {
        if is_inside(&norm, prefix) {
            return Some(format!("危险：{desc}，禁止迁移"));
        }
    }

    // 2. 反向拦截：当前路径是某个受保护目录的父级/祖先目录（例如 C:\Users、C:\ProgramData、AppData\Local\Docker）
    for (prefix, desc) in &protected {
        if is_inside(prefix, &norm) {
            return Some(format!(
                "包含受保护子目录（{desc}），禁止整目录迁移；请展开进入下级，只迁移真正安全的子目录"
            ));
        }
    }

    // 3. 禁止直接迁移用户顶层目录及其父级
    let mut forbidden_exact: Vec<(String, &str)> = Vec::new();
    for (env_key, desc) in [
        ("USERPROFILE", "用户主目录"),
        ("APPDATA", "AppData\\Roaming 顶层目录"),
        ("LOCALAPPDATA", "AppData\\Local 顶层目录"),
    ] {
        if let Ok(val) = std::env::var(env_key) {
            forbidden_exact.push((trim_trailing_sep(&val).to_lowercase(), desc));
        }
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let appdata = Path::new(&profile).join("AppData");
        forbidden_exact.push((trim_trailing_sep(&appdata.to_string_lossy()).to_lowercase(), "AppData 顶层目录"));
        for sub in ["Desktop", "Documents", "Downloads", "Pictures", "Videos", "Music"] {
            let p = Path::new(&profile).join(sub);
            forbidden_exact.push((
                trim_trailing_sep(&p.to_string_lossy()).to_lowercase(),
                "系统个人文件夹顶层（请使用 Windows 属性 → 位置 迁移，或展开只迁移其子目录）",
            ));
        }
    }
    for (exact, desc) in forbidden_exact {
        if norm == exact || is_inside(&exact, &norm) {
            return Some(format!("危险：不可整目录迁移{desc}，请展开选择具体的安全子目录"));
        }
    }

    None
}

/// 统一的路径安全分级（黑名单严格拦截系统危险，其余常见用户/应用数据大胆推荐安全迁移）
pub fn classify_path(raw: &str) -> PathClassification {
    let trimmed = trim_trailing_sep(raw);
    let path = Path::new(&trimmed);
    let resolved = long_path(path).unwrap_or_else(|| trimmed.clone());
    let resolved_path = Path::new(&resolved);

    if let Some(reason) = is_forbidden_source(resolved_path) {
        return PathClassification {
            path: resolved,
            level: MigrationRiskLevel::Forbidden,
            badge: "禁止迁移".into(),
            reason,
        };
    }

    if is_reparse_point(resolved_path) {
        return PathClassification {
            path: resolved,
            level: MigrationRiskLevel::Forbidden,
            badge: "已是连接".into(),
            reason: "该目录已是连接/目录联接，无需重复迁移".into(),
        };
    }

    if has_reparse_ancestor(resolved_path) {
        return PathClassification {
            path: resolved,
            level: MigrationRiskLevel::Forbidden,
            badge: "父级已迁移".into(),
            reason: "其父目录已是连接，禁止嵌套迁移".into(),
        };
    }

    let norm = resolved.to_lowercase();
    for preset in raw_preset_definitions() {
        let p_norm = trim_trailing_sep(&preset.path.to_string_lossy()).to_lowercase();
        if norm == p_norm || is_inside(&norm, &p_norm) {
            if preset.risk_level == MigrationRiskLevel::Forbidden {
                return PathClassification {
                    path: resolved,
                    level: MigrationRiskLevel::Forbidden,
                    badge: "建议官方迁移".into(),
                    reason: preset.tip.unwrap_or_else(|| preset.description.to_string()),
                };
            }
            if preset.risk_level == MigrationRiskLevel::Recommended {
                return PathClassification {
                    path: resolved,
                    level: MigrationRiskLevel::Recommended,
                    badge: "安全可迁移".into(),
                    reason: format!("{} · 支持无损连接迁移，软件照常使用", preset.label),
                };
            }
        }
    }

    // 少数需要留意驱动/系统组件或全局配置的目录归为谨慎
    let caution_keywords = [
        r"\appdata\local\microsoft\",
        r"\appdata\roaming\microsoft\",
        r"\appdata\local\nvidia",
        r"\appdata\local\amd",
        r"\appdata\local\intel",
        r"\programdata\",
    ];
    if caution_keywords.iter().any(|k| norm.contains(k))
        || norm.ends_with(r"\appdata\local\microsoft")
        || norm.ends_with(r"\appdata\roaming\microsoft")
    {
        return PathClassification {
            path: resolved,
            level: MigrationRiskLevel::Caution,
            badge: "谨慎迁移".into(),
            reason: "可能包含系统组件或驱动配置，建议仅在明确用途时迁移".into(),
        };
    }

    // 用户个人资料子目录（文档/下载/桌面/视频/图片/音乐下的任意子目录）均安全可迁移
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let prof_norm = trim_trailing_sep(&profile).to_lowercase();
        for (sub, label) in [
            ("documents", "文档子目录"),
            ("downloads", "下载子目录"),
            ("desktop", "桌面文件夹"),
            ("videos", "视频素材目录"),
            ("pictures", "图片资料目录"),
            ("music", "音乐资料目录"),
        ] {
            let sub_root = format!(r"{prof_norm}\{sub}");
            if is_inside(&norm, &sub_root) && norm != sub_root {
                return PathClassification {
                    path: resolved,
                    level: MigrationRiskLevel::Recommended,
                    badge: "安全可迁移".into(),
                    reason: format!("{label}，通过连接迁移到其他盘安全无损，原路径访问不变"),
                };
            }
        }

        // AppData 下非 Microsoft/Packages 的第三方应用数据目录均安全可迁移
        for appdata_sub in [r"appdata\local", r"appdata\roaming", r"appdata\locallow"] {
            let ad_root = format!(r"{prof_norm}\{appdata_sub}");
            if is_inside(&norm, &ad_root) && norm != ad_root {
                return PathClassification {
                    path: resolved,
                    level: MigrationRiskLevel::Recommended,
                    badge: "安全可迁移".into(),
                    reason: "第三方应用数据/缓存目录，关闭对应软件后可安全无损迁移".into(),
                };
            }
        }

        // 用户目录下的点开头工具目录（如 .vscode / .gradle / .ollama / .cursor 等）
        if let Some(rest) = norm.strip_prefix(&format!(r"{prof_norm}\")) {
            if rest.starts_with('.') {
                return PathClassification {
                    path: resolved,
                    level: MigrationRiskLevel::Recommended,
                    badge: "安全可迁移".into(),
                    reason: "开发工具或 AI 模型数据目录，支持无损连接迁移释放 C 盘空间".into(),
                };
            }
        }
    }

    // 其他所有未被黑名单拦截的普通目录（例如 C:\Games、C:\Projects、C:\Work 等）默认判定为安全可迁移
    PathClassification {
        path: resolved,
        level: MigrationRiskLevel::Recommended,
        badge: "安全可迁移".into(),
        reason: "普通用户/业务目录，关闭占用程序后即可通过连接安全迁移".into(),
    }
}

/// 统计源目录体积、文件数，同时收集内部子重解析点
pub fn scan_source_stats(source: &Path) -> RoomResult<(u64, u64, Vec<String>)> {
    let mut size_bytes = 0u64;
    let mut file_count = 0u64;
    let mut child_links = Vec::new();

    for entry in WalkDir::new(source).follow_links(false).into_iter().filter_map(|e| e.ok()) {
        if entry.depth() == 0 {
            continue;
        }
        let path = entry.path();
        if is_reparse_point(path) {
            child_links.push(path.display().to_string());
            continue;
        }
        if entry.file_type().is_file() {
            if let Ok(meta) = entry.metadata() {
                size_bytes = size_bytes.saturating_add(meta.len());
                file_count = file_count.saturating_add(1);
            }
        }
    }

    Ok((size_bytes, file_count, child_links))
}

/// 使用 Windows Restart Manager 检测占用目录内文件的进程
pub fn detect_locking_processes(dir: &Path) -> Vec<ProcessLockInfo> {
    let mut candidates = Vec::new();
    let priority_exts: HashSet<&str> = ["exe", "dll", "db", "sqlite", "sqlite3", "lock", "log", "dat"]
        .into_iter()
        .collect();

    for entry in WalkDir::new(dir).follow_links(false).into_iter().filter_map(|e| e.ok()) {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let is_priority = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| priority_exts.contains(e.to_ascii_lowercase().as_str()))
            .unwrap_or(false);
        candidates.push((is_priority, path.to_path_buf()));
        if candidates.len() >= MAX_RM_FILES * 2 {
            break;
        }
    }

    candidates.sort_by_key(|(is_prio, _)| !*is_prio);
    candidates.truncate(MAX_RM_FILES);
    if candidates.is_empty() {
        return Vec::new();
    }

    let mut session = 0u32;
    let mut key = [0u16; CCH_RM_SESSION_KEY as usize + 1];
    let rc = unsafe { RmStartSession(&mut session, 0, key.as_mut_ptr()) };
    if rc != 0 {
        return Vec::new();
    }

    struct RmGuard(u32);
    impl Drop for RmGuard {
        fn drop(&mut self) {
            unsafe {
                RmEndSession(self.0);
            }
        }
    }
    let _guard = RmGuard(session);

    let wide_paths: Vec<Vec<u16>> = candidates
        .iter()
        .map(|(_, p)| to_wide_null(p.as_os_str()))
        .collect();
    let ptrs: Vec<*const u16> = wide_paths.iter().map(|w| w.as_ptr()).collect();

    let reg_rc = unsafe {
        RmRegisterResources(
            session,
            ptrs.len() as u32,
            ptrs.as_ptr(),
            0,
            std::ptr::null(),
            0,
            std::ptr::null(),
        )
    };
    if reg_rc != 0 {
        return Vec::new();
    }

    let mut needed = 0u32;
    let mut count = 0u32;
    let mut reason = 0u32;
    let mut list_rc = unsafe {
        RmGetList(
            session,
            &mut needed,
            &mut count,
            std::ptr::null_mut(),
            &mut reason,
        )
    };
    if list_rc != ERROR_MORE_DATA || needed == 0 {
        return Vec::new();
    }

    let mut infos: Vec<RM_PROCESS_INFO> = vec![unsafe { std::mem::zeroed() }; needed as usize];
    count = needed;
    list_rc = unsafe {
        RmGetList(
            session,
            &mut needed,
            &mut count,
            infos.as_mut_ptr(),
            &mut reason,
        )
    };
    if list_rc != 0 {
        return Vec::new();
    }

    let mut seen = HashSet::new();
    let mut result = Vec::new();
    for info in infos.into_iter().take(count as usize) {
        let pid = info.Process.dwProcessId;
        if !seen.insert(pid) {
            continue;
        }
        let end = info
            .strAppName
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(info.strAppName.len());
        let name = String::from_utf16_lossy(&info.strAppName[..end]);
        result.push(ProcessLockInfo { pid, name });
    }
    result
}

/// 迁移前置校验
pub fn precheck_migration(source_raw: &str, target_raw: &str) -> RoomResult<PrecheckReport> {
    let source = PathBuf::from(trim_trailing_sep(source_raw));
    let target = PathBuf::from(trim_trailing_sep(target_raw));
    let mut blocking = Vec::new();
    let mut warnings = Vec::new();

    if !source.exists() || !source.is_dir() {
        blocking.push("源目录不存在或不是有效文件夹".into());
        return Ok(PrecheckReport {
            source_path: source.display().to_string(),
            target_path: target.display().to_string(),
            can_proceed: false,
            blocking_reasons: blocking,
            warnings,
            size_bytes: 0,
            file_count: 0,
            needed_space_bytes: 0,
            target_free_bytes: 0,
            child_reparse_points: Vec::new(),
            locked_by: Vec::new(),
        });
    }

    let resolved_source = long_path(&source).unwrap_or_else(|| trim_trailing_sep(source_raw));
    let resolved_source_path = Path::new(&resolved_source);

    if let Some(reason) = is_forbidden_source(resolved_source_path) {
        blocking.push(reason);
    }
    if is_reparse_point(resolved_source_path) {
        blocking.push(RoomError::AlreadyReparsePoint(resolved_source.clone()).to_string());
    }
    if has_reparse_ancestor(resolved_source_path) {
        blocking.push(RoomError::AlreadyReparsePoint(resolved_source.clone()).to_string());
    }

    let target_str = trim_trailing_sep(&target.to_string_lossy());
    if target_str.len() <= 3 {
        blocking.push("目标路径不能是盘符根目录，请指定子目录（例如 D:\\CizhenyuClean\\...）".into());
    }

    let src_vol = extract_volume_root(resolved_source_path);
    let dst_vol = extract_volume_root(&target);
    if src_vol.is_some() && dst_vol.is_some() && src_vol == dst_vol {
        blocking.push("目标目录与源目录位于同一磁盘分区，迁移无法释放 C 盘空间".into());
    }

    if is_inside(&target_str, &resolved_source) || is_inside(&resolved_source, &target_str) {
        blocking.push("源目录与目标目录不能存在父子包含关系".into());
    }

    if let Some(fs_name) = volume_filesystem_name(&target) {
        if !matches!(fs_name.as_str(), "NTFS" | "ReFS") {
            blocking.push(format!("目标盘文件系统为 {fs_name}，Junction 迁移建议使用 NTFS/ReFS"));
        }
    }

    if target.exists() {
        let is_empty = fs::read_dir(&target)
            .map(|mut d| d.next().is_none())
            .unwrap_or(false);
        if !is_empty {
            blocking.push("目标目录已存在且非空，请更换一个新的目标路径".into());
        }
    }

    let (size_bytes, file_count, child_reparse_points) = scan_source_stats(resolved_source_path)?;
    if !child_reparse_points.is_empty() {
        blocking.push(format!(
            "源目录内部包含 {} 个子连接，为防止数据误复制已中止",
            child_reparse_points.len()
        ));
    }

    let buffer = ((size_bytes as f64) * 0.1).round() as u64;
    let needed_space_bytes = size_bytes.saturating_add(buffer.max(MIN_BUFFER_BYTES));
    let target_free_bytes = disk_space(&target).map(|(free, _)| free).unwrap_or(0);
    if target_free_bytes < needed_space_bytes {
        blocking.push("目标盘可用空间不足（已含 10% 或 256MB 安全缓冲）".into());
    }

    let locked_by = detect_locking_processes(resolved_source_path);
    if !locked_by.is_empty() {
        warnings.push(format!(
            "检测到 {} 个进程可能正在占用该目录，建议关闭相关软件后再迁移",
            locked_by.len()
        ));
    }

    Ok(PrecheckReport {
        source_path: resolved_source,
        target_path: target_str,
        can_proceed: blocking.is_empty(),
        blocking_reasons: blocking,
        warnings,
        size_bytes,
        file_count,
        needed_space_bytes,
        target_free_bytes,
        child_reparse_points,
        locked_by,
    })
}

/// 递归复制目录（不跟随连接，保留只读属性）
fn copy_dir_recursive<F>(
    src: &Path,
    dst: &Path,
    task_id: &str,
    stage: &str,
    total_bytes: u64,
    total_files: u64,
    cancel: &AtomicBool,
    on_progress: &F,
) -> RoomResult<(u64, u64)>
where
    F: Fn(MigrationProgress),
{
    fs::create_dir_all(dst)?;
    let mut copied_bytes = 0u64;
    let mut copied_files = 0u64;
    let mut last_emit = Instant::now();
    let mut buf = vec![0u8; 256 * 1024];

    for entry in WalkDir::new(src).follow_links(false).into_iter() {
        if cancel.load(Ordering::Relaxed) {
            return Err(RoomError::Cancelled);
        }
        let entry = entry.map_err(|e| RoomError::Io(e.into()))?;
        let rel = entry
            .path()
            .strip_prefix(src)
            .map_err(|_| RoomError::InvalidTarget("路径前缀解析失败".into()))?;
        if rel.as_os_str().is_empty() {
            continue;
        }
        if is_reparse_point(entry.path()) {
            return Err(RoomError::ContainsChildReparsePoint(
                entry.path().display().to_string(),
            ));
        }

        let target_path = dst.join(rel);
        if entry.file_type().is_dir() {
            fs::create_dir_all(&target_path)?;
        } else if entry.file_type().is_file() {
            if let Some(parent) = target_path.parent() {
                fs::create_dir_all(parent)?;
            }
            let mut reader = fs::File::open(entry.path())?;
            let mut writer = fs::File::create(&target_path)?;
            loop {
                if cancel.load(Ordering::Relaxed) {
                    return Err(RoomError::Cancelled);
                }
                let n = reader.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                writer.write_all(&buf[..n])?;
                copied_bytes = copied_bytes.saturating_add(n as u64);
                if last_emit.elapsed() >= Duration::from_millis(100) {
                    on_progress(MigrationProgress {
                        task_id: task_id.to_string(),
                        stage: stage.to_string(),
                        copied_bytes,
                        total_bytes,
                        copied_files,
                        total_files,
                        current_file: rel.display().to_string(),
                    });
                    last_emit = Instant::now();
                }
            }
            writer.flush()?;
            if let Ok(meta) = entry.metadata() {
                if meta.permissions().readonly() {
                    if let Ok(dst_meta) = fs::metadata(&target_path) {
                        let mut perms = dst_meta.permissions();
                        perms.set_readonly(true);
                        let _ = fs::set_permissions(&target_path, perms);
                    }
                }
            }
            copied_files = copied_files.saturating_add(1);
        }
    }

    on_progress(MigrationProgress {
        task_id: task_id.to_string(),
        stage: stage.to_string(),
        copied_bytes,
        total_bytes,
        copied_files,
        total_files,
        current_file: String::new(),
    });

    Ok((copied_bytes, copied_files))
}

/// 递归删除普通目录（先清除只读位，绝不跟随连接）
pub fn remove_normal_dir_safe(dir: &Path) -> RoomResult<()> {
    if !dir.exists() {
        return Ok(());
    }
    if is_reparse_point(dir) {
        return remove_junction_only(dir);
    }
    for entry in WalkDir::new(dir)
        .follow_links(false)
        .contents_first(true)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        let p = entry.path();
        if is_reparse_point(p) {
            let _ = remove_junction_only(p);
            continue;
        }
        if entry.file_type().is_file() {
            if let Ok(meta) = fs::metadata(p) {
                if meta.permissions().readonly() {
                    let mut perms = meta.permissions();
                    perms.set_readonly(false);
                    let _ = fs::set_permissions(p, perms);
                }
            }
            fs::remove_file(p)?;
        } else if entry.file_type().is_dir() {
            fs::remove_dir(p)?;
        }
    }
    Ok(())
}

/// 执行 6 步原子迁移
pub fn execute_migration<F>(
    source_raw: &str,
    target_raw: &str,
    label: Option<String>,
    keep_backup: bool,
    cancel: Arc<AtomicBool>,
    on_progress: F,
) -> RoomResult<MigrationRecord>
where
    F: Fn(MigrationProgress),
{
    let report = precheck_migration(source_raw, target_raw)?;
    if !report.can_proceed {
        return Err(RoomError::InvalidTarget(report.blocking_reasons.join("；")));
    }

    let task_id = Uuid::new_v4().to_string();
    let short_id = &task_id[..8];
    let source = PathBuf::from(&report.source_path);
    let target = PathBuf::from(&report.target_path);

    let target_parent = target
        .parent()
        .ok_or_else(|| RoomError::InvalidTarget("目标目录缺少父目录".into()))?;
    let source_parent = source
        .parent()
        .ok_or_else(|| RoomError::InvalidTarget("源目录缺少父目录".into()))?;
    let source_name = source
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("migrated");
    let display_label = label
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| source_name.to_string());

    let temp_target = target_parent.join(format!(".__cizhenyuclean_tmp_{short_id}"));
    let backup_path = source_parent.join(format!("{source_name}.__cizhenyuclean_bak_{short_id}"));

    let mut journal = JournalEntry {
        task_id: task_id.clone(),
        label: display_label.clone(),
        source_path: report.source_path.clone(),
        target_path: report.target_path.clone(),
        temp_target_path: temp_target.display().to_string(),
        backup_path: backup_path.display().to_string(),
        state: JournalState::Prechecked,
        size_bytes: report.size_bytes,
        file_count: report.file_count,
        keep_backup,
        updated_at: Utc::now().to_rfc3339(),
    };
    save_journal_entry(&journal)?;

    journal.state = JournalState::Copying;
    journal.updated_at = Utc::now().to_rfc3339();
    save_journal_entry(&journal)?;

    let copy_res = copy_dir_recursive(
        &source,
        &temp_target,
        &task_id,
        "copying",
        report.size_bytes,
        report.file_count,
        &cancel,
        &on_progress,
    );
    let (copied_bytes, copied_files) = match copy_res {
        Ok(stats) => stats,
        Err(err) => {
            let _ = remove_normal_dir_safe(&temp_target);
            journal.state = JournalState::RolledBack;
            journal.updated_at = Utc::now().to_rfc3339();
            let _ = save_journal_entry(&journal);
            return Err(err);
        }
    };

    if copied_bytes != report.size_bytes || copied_files != report.file_count {
        let _ = remove_normal_dir_safe(&temp_target);
        journal.state = JournalState::RolledBack;
        let _ = save_journal_entry(&journal);
        return Err(RoomError::VerificationFailed(format!(
            "源({} 文件 / {} 字节)与副本({} 文件 / {} 字节)不一致",
            report.file_count, report.size_bytes, copied_files, copied_bytes
        )));
    }
    journal.state = JournalState::Verified;
    journal.updated_at = Utc::now().to_rfc3339();
    save_journal_entry(&journal)?;

    if target.exists() {
        let _ = fs::remove_dir(&target);
    }
    if let Err(err) = fs::rename(&temp_target, &target) {
        let _ = remove_normal_dir_safe(&temp_target);
        journal.state = JournalState::RolledBack;
        let _ = save_journal_entry(&journal);
        return Err(RoomError::Io(err));
    }
    journal.state = JournalState::TargetReady;
    journal.updated_at = Utc::now().to_rfc3339();
    save_journal_entry(&journal)?;

    if let Err(err) = fs::rename(&source, &backup_path) {
        let _ = remove_normal_dir_safe(&target);
        journal.state = JournalState::RolledBack;
        let _ = save_journal_entry(&journal);
        return Err(RoomError::InUse(vec![format!(
            "源目录重命名失败，可能仍被其他程序占用: {err}"
        )]));
    }
    journal.state = JournalState::OriginalBackedUp;
    journal.updated_at = Utc::now().to_rfc3339();
    save_journal_entry(&journal)?;

    if let Err(err) = create_junction(&source, &target) {
        let _ = fs::rename(&backup_path, &source);
        let _ = remove_normal_dir_safe(&target);
        journal.state = JournalState::RolledBack;
        let _ = save_journal_entry(&journal);
        return Err(err);
    }
    journal.state = JournalState::LinkCreated;
    journal.updated_at = Utc::now().to_rfc3339();
    save_journal_entry(&journal)?;

    let verified_ok = inspect_link(&source)
        .ok()
        .flatten()
        .map(|info| {
            trim_trailing_sep(&info.target_path.to_string_lossy())
                .eq_ignore_ascii_case(&report.target_path)
        })
        .unwrap_or(false);
    if !verified_ok {
        let _ = remove_junction_only(&source);
        let _ = fs::rename(&backup_path, &source);
        let _ = remove_normal_dir_safe(&target);
        journal.state = JournalState::RolledBack;
        let _ = save_journal_entry(&journal);
        return Err(RoomError::VerificationFailed("Junction 指向校验失败，已自动回滚".into()));
    }

    let kept_backup_path = if keep_backup {
        Some(backup_path.display().to_string())
    } else {
        let _ = remove_normal_dir_safe(&backup_path);
        None
    };

    let record = MigrationRecord {
        id: task_id.clone(),
        label: display_label,
        source_path: report.source_path,
        target_path: report.target_path,
        status: if kept_backup_path.is_some() {
            MigrationStatus::HasBackup
        } else {
            MigrationStatus::Healthy
        },
        backup_path: kept_backup_path,
        link_type: LinkType::Junction,
        size_bytes: report.size_bytes,
        file_count: report.file_count,
        created_at: Utc::now().to_rfc3339(),
    };
    upsert_migration(record.clone())?;

    journal.state = JournalState::Completed;
    journal.updated_at = Utc::now().to_rfc3339();
    save_journal_entry(&journal)?;
    let _ = remove_journal_entry(&task_id);

    Ok(record)
}

/// 带实时进度回调的普通目录安全删除（供释放备份空间时向前端汇报进度）
fn remove_normal_dir_with_progress<F>(
    dir: &Path,
    task_id: &str,
    total_bytes: u64,
    total_files: u64,
    on_progress: &F,
) -> RoomResult<()>
where
    F: Fn(MigrationProgress),
{
    if !dir.exists() {
        return Ok(());
    }
    if is_reparse_point(dir) {
        return remove_junction_only(dir);
    }
    let mut removed_bytes = 0u64;
    let mut removed_files = 0u64;
    let mut last_emit = Instant::now();

    for entry in WalkDir::new(dir)
        .follow_links(false)
        .contents_first(true)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        let p = entry.path();
        if is_reparse_point(p) {
            let _ = remove_junction_only(p);
            continue;
        }
        if entry.file_type().is_file() {
            let len = entry.metadata().map(|m| m.len()).unwrap_or(0);
            if let Ok(meta) = fs::metadata(p) {
                if meta.permissions().readonly() {
                    let mut perms = meta.permissions();
                    perms.set_readonly(false);
                    let _ = fs::set_permissions(p, perms);
                }
            }
            fs::remove_file(p)?;
            removed_bytes = removed_bytes.saturating_add(len);
            removed_files = removed_files.saturating_add(1);
            if last_emit.elapsed() >= Duration::from_millis(80) {
                on_progress(MigrationProgress {
                    task_id: task_id.to_string(),
                    stage: "freeing".to_string(),
                    copied_bytes: removed_bytes,
                    total_bytes: total_bytes.max(removed_bytes),
                    copied_files: removed_files,
                    total_files: total_files.max(removed_files),
                    current_file: p
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("")
                        .to_string(),
                });
                last_emit = Instant::now();
            }
        } else if entry.file_type().is_dir() {
            fs::remove_dir(p)?;
        }
    }

    on_progress(MigrationProgress {
        task_id: task_id.to_string(),
        stage: "freeing".to_string(),
        copied_bytes: total_bytes.max(removed_bytes),
        total_bytes: total_bytes.max(removed_bytes),
        copied_files: total_files.max(removed_files),
        total_files: total_files.max(removed_files),
        current_file: "即将完成…".to_string(),
    });
    Ok(())
}

pub fn delete_migration_backup_with_progress<F>(id: &str, on_progress: F) -> RoomResult<u64>
where
    F: Fn(MigrationProgress),
{
    let mut records = load_migrations();
    let idx = records
        .iter()
        .position(|r| r.id == id)
        .ok_or_else(|| RoomError::RecordNotFound(id.to_string()))?;
    let Some(bak_str) = records[idx].backup_path.clone() else {
        return Ok(0);
    };
    let bak = Path::new(&bak_str);
    let freed = if bak.exists() {
        on_progress(MigrationProgress {
            task_id: id.to_string(),
            stage: "preparing".to_string(),
            copied_bytes: 0,
            total_bytes: records[idx].size_bytes,
            copied_files: 0,
            total_files: records[idx].file_count,
            current_file: "正在统计待释放的 C 盘旧副本…".to_string(),
        });
        let (bytes, files, _) = scan_source_stats(bak).unwrap_or((records[idx].size_bytes, records[idx].file_count, Vec::new()));
        remove_normal_dir_with_progress(bak, id, bytes, files, &on_progress)?;
        bytes
    } else {
        0
    };
    records[idx].backup_path = None;
    records[idx].status = MigrationStatus::Healthy;
    crate::core::registry::save_migrations(&records)?;
    Ok(freed)
}

pub fn restore_migration_with_progress<F>(
    id: &str,
    delete_target: bool,
    on_progress: F,
) -> RoomResult<()>
where
    F: Fn(MigrationProgress),
{
    let record = load_migrations()
        .into_iter()
        .find(|r| r.id == id)
        .ok_or_else(|| RoomError::RecordNotFound(id.to_string()))?;

    let source = PathBuf::from(&record.source_path);
    let target = PathBuf::from(&record.target_path);

    let info = inspect_link(&source)?
        .ok_or_else(|| RoomError::NotAReparsePoint(record.source_path.clone()))?;
    if !trim_trailing_sep(&info.target_path.to_string_lossy())
        .eq_ignore_ascii_case(&trim_trailing_sep(&record.target_path))
    {
        return Err(RoomError::VerificationFailed(
            "原位置连接指向已变更，为确保安全请手动核查".into(),
        ));
    }

    if !target.exists() {
        return Err(RoomError::NotFound(record.target_path.clone()));
    }

    on_progress(MigrationProgress {
        task_id: id.to_string(),
        stage: "preparing".to_string(),
        copied_bytes: 0,
        total_bytes: record.size_bytes,
        copied_files: 0,
        total_files: record.file_count,
        current_file: "正在校验目标数据与 C 盘可用空间…".to_string(),
    });

    let (size_bytes, file_count, _) = scan_source_stats(&target)?;
    let (free_c, _) = disk_space(&source)?;
    if free_c < size_bytes.saturating_add(MIN_BUFFER_BYTES) {
        return Err(RoomError::InsufficientSpace {
            needed: size_bytes.saturating_add(MIN_BUFFER_BYTES),
            available: free_c,
        });
    }

    let source_parent = source
        .parent()
        .ok_or_else(|| RoomError::InvalidTarget("源目录缺少父目录".into()))?;
    let restore_tmp = source_parent.join(format!(".__cizhenyuclean_restore_{}", &id[..8]));
    let cancel = AtomicBool::new(false);
    let (copied_bytes, copied_files) = copy_dir_recursive(
        &target,
        &restore_tmp,
        id,
        "restoring",
        size_bytes,
        file_count,
        &cancel,
        &on_progress,
    )?;

    if copied_bytes != size_bytes || copied_files != file_count {
        let _ = remove_normal_dir_safe(&restore_tmp);
        return Err(RoomError::VerificationFailed("还原数据校验不一致，已中止".into()));
    }

    on_progress(MigrationProgress {
        task_id: id.to_string(),
        stage: "switching".to_string(),
        copied_bytes: size_bytes,
        total_bytes: size_bytes,
        copied_files: file_count,
        total_files: file_count,
        current_file: "正在移除连接并切换回原目录…".to_string(),
    });

    remove_junction_only(&source)?;
    if let Err(err) = fs::rename(&restore_tmp, &source) {
        let _ = create_junction(&source, &target);
        let _ = remove_normal_dir_safe(&restore_tmp);
        return Err(RoomError::Io(err));
    }

    if let Some(ref bak) = record.backup_path {
        let _ = remove_normal_dir_safe(Path::new(bak));
    }
    if delete_target {
        on_progress(MigrationProgress {
            task_id: id.to_string(),
            stage: "cleaning_target".to_string(),
            copied_bytes: size_bytes,
            total_bytes: size_bytes,
            copied_files: file_count,
            total_files: file_count,
            current_file: "正在清理目标盘副本…".to_string(),
        });
        let _ = remove_normal_dir_safe(&target);
    }
    remove_migration(id)?;
    Ok(())
}

pub fn recover_task(task_id: &str, action: RecoveryAction) -> RoomResult<()> {
    let entry = load_journal()
        .into_iter()
        .find(|e| e.task_id == task_id)
        .ok_or_else(|| RoomError::RecordNotFound(task_id.to_string()))?;

    let source = Path::new(&entry.source_path);
    let target = Path::new(&entry.target_path);
    let temp_target = Path::new(&entry.temp_target_path);
    let backup = Path::new(&entry.backup_path);

    match action {
        RecoveryAction::Rollback => {
            if is_reparse_point(source) {
                let _ = remove_junction_only(source);
            }
            if backup.exists() && !source.exists() {
                fs::rename(backup, source)?;
            }
            if temp_target.exists() {
                let _ = remove_normal_dir_safe(temp_target);
            }
            if target.exists() && entry.state != JournalState::Completed {
                let _ = remove_normal_dir_safe(target);
            }
            let _ = remove_journal_entry(task_id);
        }
        RecoveryAction::Finish => {
            if temp_target.exists() && !target.exists() {
                fs::rename(temp_target, target)?;
            }
            if source.exists() && !is_reparse_point(source) && !backup.exists() {
                fs::rename(source, backup)?;
            }
            if !source.exists() && target.exists() {
                create_junction(source, target)?;
            }
            let kept_backup_path = if entry.keep_backup && backup.exists() {
                Some(entry.backup_path.clone())
            } else {
                if backup.exists() {
                    let _ = remove_normal_dir_safe(backup);
                }
                None
            };
            upsert_migration(MigrationRecord {
                id: entry.task_id.clone(),
                label: entry.label.clone(),
                source_path: entry.source_path.clone(),
                target_path: entry.target_path.clone(),
                status: if kept_backup_path.is_some() {
                    MigrationStatus::HasBackup
                } else {
                    MigrationStatus::Healthy
                },
                backup_path: kept_backup_path,
                link_type: LinkType::Junction,
                size_bytes: entry.size_bytes,
                file_count: entry.file_count,
                created_at: Utc::now().to_rfc3339(),
            })?;
            let _ = remove_journal_entry(task_id);
        }
    }
    Ok(())
}

struct PresetDef {
    id: &'static str,
    category: &'static str,
    label: &'static str,
    description: &'static str,
    path: PathBuf,
    risk_level: MigrationRiskLevel,
    tip: Option<String>,
}

fn raw_preset_definitions() -> Vec<PresetDef> {
    let local = std::env::var("LOCALAPPDATA").unwrap_or_default();
    let roaming = std::env::var("APPDATA").unwrap_or_default();
    let profile = std::env::var("USERPROFILE").unwrap_or_default();

    vec![
        // 聊天与协作
        PresetDef { id: "wechat_docs", category: "聊天协作", label: "微信数据 (WeChat Files)", description: "聊天记录、图片、视频与接收文件", path: Path::new(&profile).join("Documents").join("WeChat Files"), risk_level: MigrationRiskLevel::Recommended, tip: Some("迁移前请完全退出微信".into()) },
        PresetDef { id: "xwechat", category: "聊天协作", label: "新版微信 (xwechat_files)", description: "微信 4.x 聊天文件与缓存目录", path: Path::new(&profile).join("Documents").join("xwechat_files"), risk_level: MigrationRiskLevel::Recommended, tip: Some("迁移前请完全退出微信".into()) },
        PresetDef { id: "qq_files", category: "聊天协作", label: "QQ 数据 (Tencent Files)", description: "QQ 聊天记录、图片与文件缓存", path: Path::new(&profile).join("Documents").join("Tencent Files"), risk_level: MigrationRiskLevel::Recommended, tip: Some("迁移前请完全退出 QQ".into()) },
        PresetDef { id: "dingtalk", category: "聊天协作", label: "钉钉数据 (DingTalk)", description: "钉钉聊天文件、缓存与离线资源", path: Path::new(&roaming).join("DingTalk"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "feishu", category: "聊天协作", label: "飞书数据 (LarkShell)", description: "飞书缓存、文档与音视频资源", path: Path::new(&roaming).join("LarkShell"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "telegram", category: "聊天协作", label: "Telegram Desktop", description: "Telegram 媒体缓存与会话数据", path: Path::new(&roaming).join("Telegram Desktop"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "discord_cache", category: "聊天协作", label: "Discord 客户端缓存", description: "Discord 媒体、网页与表情缓存", path: Path::new(&roaming).join("discord").join("Cache"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "slack_data", category: "聊天协作", label: "Slack 客户端数据", description: "Slack 缓存与本地历史资源", path: Path::new(&roaming).join("Slack").join("Cache"), risk_level: MigrationRiskLevel::Recommended, tip: None },

        // AI 与大模型
        PresetDef { id: "ollama_models", category: "AI 大模型", label: "Ollama 模型库", description: "本地大语言模型权重文件（通常数十 GB）", path: Path::new(&profile).join(".ollama").join("models"), risk_level: MigrationRiskLevel::Recommended, tip: Some("也支持设置环境变量 OLLAMA_MODELS 迁移".into()) },
        PresetDef { id: "hf_cache", category: "AI 大模型", label: "Hugging Face 缓存", description: "Transformers / Diffusers 模型与数据集缓存", path: Path::new(&profile).join(".cache").join("huggingface"), risk_level: MigrationRiskLevel::Caution, tip: Some("内部包含相对符号链接，建议优先通过环境变量 HF_HOME 迁移".into()) },
        PresetDef { id: "lmstudio_models", category: "AI 大模型", label: "LM Studio 模型库", description: "LM Studio 下载的 GGUF 等大模型文件", path: Path::new(&profile).join(".lmstudio").join("models"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "torch_cache", category: "AI 大模型", label: "PyTorch 模型缓存", description: "torch.hub 预训练权重与下载缓存", path: Path::new(&profile).join(".cache").join("torch"), risk_level: MigrationRiskLevel::Recommended, tip: None },

        // 开发与构建工具
        PresetDef { id: "npm_cache", category: "开发构建", label: "npm 全局缓存", description: "Node.js 包下载缓存", path: Path::new(&local).join("npm-cache"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "pnpm_store", category: "开发构建", label: "pnpm 存储仓库", description: "pnpm 全局内容寻址包存储", path: Path::new(&local).join("pnpm").join("store"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "yarn_cache", category: "开发构建", label: "Yarn 缓存", description: "Yarn 包管理器下载缓存", path: Path::new(&local).join("Yarn").join("Cache"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "pip_cache", category: "开发构建", label: "pip 下载缓存", description: "Python pip 安装包缓存", path: Path::new(&local).join("pip").join("cache"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "uv_cache", category: "开发构建", label: "uv Python 缓存", description: "Astral uv 高速包缓存目录", path: Path::new(&local).join("uv").join("cache"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "cargo_registry", category: "开发构建", label: "Rust Cargo 仓库", description: "crates.io 下载缓存与源码", path: Path::new(&profile).join(".cargo").join("registry"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "gradle_cache", category: "开发构建", label: "Gradle 缓存", description: "Java / Android 构建依赖缓存", path: Path::new(&profile).join(".gradle").join("caches"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "maven_repo", category: "开发构建", label: "Maven 本地仓库 (.m2)", description: "Java Maven 依赖包仓库", path: Path::new(&profile).join(".m2").join("repository"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "nuget_pkgs", category: "开发构建", label: "NuGet 包缓存", description: ".NET 项目全局包缓存", path: Path::new(&profile).join(".nuget").join("packages"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "jetbrains", category: "开发构建", label: "JetBrains IDE 缓存", description: "IDEA / PyCharm / WebStorm 索引与日志", path: Path::new(&local).join("JetBrains"), risk_level: MigrationRiskLevel::Recommended, tip: Some("迁移前请关闭所有 JetBrains IDE".into()) },
        PresetDef { id: "android_sdk", category: "开发构建", label: "Android SDK", description: "Android 编译工具链与模拟器镜像", path: Path::new(&local).join("Android").join("Sdk"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "vscode_ext", category: "开发构建", label: "VS Code 扩展目录", description: "已安装的 VS Code 插件目录", path: Path::new(&profile).join(".vscode").join("extensions"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "docker_wsl", category: "开发构建", label: "Docker Desktop 虚拟盘", description: "WSL2 容器与镜像磁盘 ext4.vhdx", path: Path::new(&local).join("Docker").join("wsl"), risk_level: MigrationRiskLevel::Forbidden, tip: Some("切勿使用连接：请在 Docker Desktop 设置 → Resources → Disk image location 直接迁移".into()) },

        // 设计与视频剪辑
        PresetDef { id: "adobe_cache", category: "设计剪辑", label: "Adobe 媒体缓存", description: "Premiere / AE 公共媒体缓存", path: Path::new(&roaming).join("Adobe").join("Common"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "jianying", category: "设计剪辑", label: "剪映专业版数据", description: "剪映草稿、素材与渲染缓存", path: Path::new(&local).join("JianyingPro").join("User Data"), risk_level: MigrationRiskLevel::Recommended, tip: Some("迁移前请关闭剪映专业版".into()) },
        PresetDef { id: "capcut", category: "设计剪辑", label: "CapCut 数据", description: "CapCut 国际版草稿与缓存", path: Path::new(&local).join("CapCut").join("User Data"), risk_level: MigrationRiskLevel::Recommended, tip: None },
        PresetDef { id: "blender_cache", category: "设计剪辑", label: "Blender 用户配置与插件", description: "Blender 插件与本地缓存资产", path: Path::new(&roaming).join("Blender Foundation").join("Blender"), risk_level: MigrationRiskLevel::Recommended, tip: None },
    ]
}

/// 快速返回预设列表（先不统计体积，秒开页面）
pub fn list_migration_presets(with_sizes: bool) -> Vec<MigrationPreset> {
    let defs = raw_preset_definitions();
    let mut presets: Vec<MigrationPreset> = if with_sizes {
        defs.into_par_iter()
            .map(|d| {
                let exists = d.path.exists() && d.path.is_dir();
                let is_already_migrated = exists && is_reparse_point(&d.path);
                let (size_bytes, file_count) = if exists && !is_already_migrated {
                    crate::core::scanner::measure_path(&d.path, None)
                } else {
                    (0, 0)
                };
                MigrationPreset {
                    id: d.id.to_string(),
                    category: d.category.to_string(),
                    label: d.label.to_string(),
                    description: d.description.to_string(),
                    path: d.path.display().to_string(),
                    exists,
                    is_already_migrated,
                    risk_level: d.risk_level,
                    tip: d.tip,
                    size_bytes,
                    file_count,
                }
            })
            .collect()
    } else {
        defs.into_iter()
            .map(|d| {
                let exists = d.path.exists() && d.path.is_dir();
                let is_already_migrated = exists && is_reparse_point(&d.path);
                MigrationPreset {
                    id: d.id.to_string(),
                    category: d.category.to_string(),
                    label: d.label.to_string(),
                    description: d.description.to_string(),
                    path: d.path.display().to_string(),
                    exists,
                    is_already_migrated,
                    risk_level: d.risk_level,
                    tip: d.tip,
                    size_bytes: 0,
                    file_count: 0,
                }
            })
            .collect()
    };

    // 存在的目录按体积降序排在前面，方便一眼找到最占空间的目录
    presets.sort_by(|a, b| {
        b.exists
            .cmp(&a.exists)
            .then_with(|| b.size_bytes.cmp(&a.size_bytes))
            .then_with(|| a.label.cmp(&b.label))
    });
    presets
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalLinkEntry {
    pub label: String,
    pub source_path: String,
    pub target_path: String,
    pub link_type: LinkType,
    pub is_cross_drive: bool,
    pub is_relative: bool,
    pub size_bytes: u64,
    pub file_count: u64,
    pub status: MigrationStatus,
    pub can_adopt: bool,
}

/// Windows 历史兼容内置 Junction 名称黑名单（防止误扫系统自带链接）
fn is_builtin_windows_compat_link(path: &Path) -> bool {
    let norm = trim_trailing_sep(&path.to_string_lossy()).to_lowercase();
    let exact_builtin = [
        r"c:\documents and settings",
        r"c:\users\all users",
        r"c:\users\default user",
        r"c:\programdata\application data",
        r"c:\programdata\desktop",
        r"c:\programdata\documents",
        r"c:\programdata\start menu",
        r"c:\programdata\templates",
    ];
    if exact_builtin.contains(&norm.as_str()) {
        return true;
    }

    if let Ok(profile) = std::env::var("USERPROFILE") {
        let prof = trim_trailing_sep(&profile).to_lowercase();
        let user_compat = [
            "application data",
            "cookies",
            "local settings",
            "my documents",
            "nethood",
            "printhood",
            "recent",
            "sendto",
            "start menu",
            "templates",
            r"documents\my music",
            r"documents\my pictures",
            r"documents\my videos",
            r"appdata\local\application data",
            r"appdata\local\history",
            r"appdata\local\temporary internet files",
        ];
        for rel in user_compat {
            if norm == format!(r"{prof}\{rel}") {
                return true;
            }
        }
    }
    false
}

/// 智能快扫其他工具或 `mklink` 构建的外部目录连接（自动过滤 Windows 内置链接、OneDrive 占位符与开发工具噪音）
pub fn scan_external_links(include_same_drive: bool) -> Vec<ExternalLinkEntry> {
    let managed: HashSet<String> = load_migrations()
        .into_iter()
        .map(|r| trim_trailing_sep(&r.source_path).to_lowercase())
        .collect();

    let skip_dirs: HashSet<&str> = [
        "windows",
        "program files",
        "program files (x86)",
        "programdata",
        "recovery",
        "system volume information",
        "$recycle.bin",
        "node_modules",
        ".git",
        ".pnpm",
        "venv",
        ".venv",
        "__pycache__",
        "target",
        "packages",
        "windowsapps",
    ]
    .into_iter()
    .collect();

    let mut scan_roots: Vec<(PathBuf, usize)> = vec![(PathBuf::from(r"C:\"), 2)];
    if let Ok(profile) = std::env::var("USERPROFILE") {
        scan_roots.push((PathBuf::from(&profile), 3));
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        scan_roots.push((PathBuf::from(local), 2));
    }
    if let Ok(roaming) = std::env::var("APPDATA") {
        scan_roots.push((PathBuf::from(roaming), 2));
    }

    let mut seen_sources = HashSet::new();
    let mut raw_found: Vec<(PathBuf, crate::core::junction::ReparseInfo)> = Vec::new();

    for (root, max_depth) in scan_roots {
        if !root.exists() {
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
            if entry.depth() == 0 {
                continue;
            }
            let p = entry.path();
            let name_lower = entry.file_name().to_string_lossy().to_lowercase();

            if is_reparse_point(p) {
                if entry.file_type().is_dir() {
                    it.skip_current_dir();
                }
                let norm = trim_trailing_sep(&p.to_string_lossy()).to_lowercase();
                if managed.contains(&norm) || !seen_sources.insert(norm) {
                    continue;
                }
                if is_builtin_windows_compat_link(p) {
                    continue;
                }
                // 仅保留目录型 Junction 与目录 Symlink（自动过滤 OneDrive 云占位符、WindowsApps 执行别名等）
                if let Ok(Some(info)) = inspect_link(p) {
                    if matches!(info.link_type, LinkType::Junction | LinkType::SymlinkDir) {
                        raw_found.push((p.to_path_buf(), info));
                    }
                }
                continue;
            }

            if entry.file_type().is_dir() && skip_dirs.contains(name_lower.as_str()) {
                it.skip_current_dir();
            }
        }
    }

    let mut entries: Vec<ExternalLinkEntry> = raw_found
        .into_par_iter()
        .filter_map(|(source, info)| {
            let source_str = trim_trailing_sep(&source.to_string_lossy());
            let target_str = trim_trailing_sep(&info.target_path.to_string_lossy());
            let src_vol = extract_volume_root(&source);
            let dst_vol = extract_volume_root(&info.target_path);
            let is_cross_drive = src_vol.is_some() && dst_vol.is_some() && src_vol != dst_vol;

            if !include_same_drive && !is_cross_drive {
                return None;
            }

            let status = if let Some(ref vol) = dst_vol {
                if !Path::new(vol).exists() {
                    MigrationStatus::VolumeOffline
                } else if !info.target_path.exists() {
                    MigrationStatus::TargetMissing
                } else {
                    MigrationStatus::Healthy
                }
            } else if !info.target_path.exists() {
                MigrationStatus::TargetMissing
            } else {
                MigrationStatus::Healthy
            };

            let (size_bytes, file_count) = if status == MigrationStatus::Healthy {
                crate::core::scanner::measure_path(&info.target_path, None)
            } else {
                (0, 0)
            };

            let label = source
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("外部连接")
                .to_string();

            let can_adopt = is_cross_drive
                && !info.is_relative
                && status == MigrationStatus::Healthy
                && is_forbidden_source(&source).is_none();

            Some(ExternalLinkEntry {
                label,
                source_path: source_str,
                target_path: target_str,
                link_type: info.link_type,
                is_cross_drive,
                is_relative: info.is_relative,
                size_bytes,
                file_count,
                status,
                can_adopt,
            })
        })
        .collect();

    entries.sort_by(|a, b| {
        b.is_cross_drive
            .cmp(&a.is_cross_drive)
            .then_with(|| b.size_bytes.cmp(&a.size_bytes))
            .then_with(|| a.label.cmp(&b.label))
    });
    entries
}

/// 将外部发现的跨盘目录连接纳入 CizhenyuClean 台账托管（不移动文件，仅登记保护与后续管理）
pub fn adopt_external_link(
    source_raw: &str,
    label: Option<String>,
) -> RoomResult<MigrationRecord> {
    let source_str = trim_trailing_sep(source_raw);
    let source = PathBuf::from(&source_str);

    if is_builtin_windows_compat_link(&source) {
        return Err(RoomError::ProtectedPath(
            "Windows 系统内置兼容链接不可纳入托管".into(),
        ));
    }
    if let Some(reason) = is_forbidden_source(&source) {
        return Err(RoomError::ProtectedPath(reason));
    }

    let info = inspect_link(&source)?
        .ok_or_else(|| RoomError::NotAReparsePoint(source_str.clone()))?;
    if !matches!(info.link_type, LinkType::Junction | LinkType::SymlinkDir) {
        return Err(RoomError::InvalidTarget("仅支持托管目录型 Junction 或目录符号链接".into()));
    }
    if info.is_relative {
        return Err(RoomError::InvalidTarget("暂不支持托管相对路径符号链接".into()));
    }

    let target_str = trim_trailing_sep(&info.target_path.to_string_lossy());
    if !info.target_path.exists() {
        return Err(RoomError::NotFound(target_str));
    }

    let existing = load_migrations();
    if let Some(found) = existing
        .into_iter()
        .find(|r| trim_trailing_sep(&r.source_path).eq_ignore_ascii_case(&source_str))
    {
        return Ok(found);
    }

    let (size_bytes, file_count) = crate::core::scanner::measure_path(&info.target_path, None);
    let display_label = label
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            source
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("已托管目录")
                .to_string()
        });

    let record = MigrationRecord {
        id: Uuid::new_v4().to_string(),
        label: display_label,
        source_path: source_str,
        target_path: target_str,
        backup_path: None,
        link_type: info.link_type,
        size_bytes,
        file_count,
        created_at: Utc::now().to_rfc3339(),
        status: MigrationStatus::Healthy,
    };
    upsert_migration(record.clone())?;
    Ok(record)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parent_of_forbidden_dir_is_also_forbidden() {
        // C:\Users 包含用户主目录与 AppData\Local\Packages，绝不能标记为安全可迁移
        assert_eq!(classify_path(r"C:\Users").level, MigrationRiskLevel::Forbidden);
        // C:\ProgramData 包含 ProgramData\Microsoft，必须拦截
        assert_eq!(classify_path(r"C:\ProgramData").level, MigrationRiskLevel::Forbidden);
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            // AppData\Local\Docker 包含禁止连接的 Docker\wsl，父级也必须拦截
            let docker_parent = Path::new(&local).join("Docker");
            assert_eq!(
                classify_path(&docker_parent.to_string_lossy()).level,
                MigrationRiskLevel::Forbidden
            );
            // 真正纯净的第三方目录应标记为安全可迁移
            let npm = Path::new(&local).join("npm-cache");
            assert_eq!(
                classify_path(&npm.to_string_lossy()).level,
                MigrationRiskLevel::Recommended
            );
        }
    }
}
