//! AppData 残留软件目录检测（借鉴 Roomy LeftoverFinder）
//!
//! 极度保守策略：仅当目录满足以下全部条件时才会列为“需你确认项”：
//! 1. 不在系统/驱动/工具/常见应用白名单中
//! 2. 不在 CizhenyuClean 已迁移连接台账中
//! 3. 名称与注册表（64/32位 HKLM + HKCU Uninstall）、Store Packages 及 Program Files 无包含关系
//! 4. 总体积 >= 50 MB
//! 5. 最近 90 天内没有任何文件修改

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use walkdir::WalkDir;
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY};
use winreg::RegKey;

use crate::core::safe_fs::{is_reparse_point, trim_trailing_sep};

pub const MIN_LEFTOVER_BYTES: u64 = 50 * 1024 * 1024;
pub const MIN_IDLE_DAYS: u64 = 90;

#[derive(Debug, Clone)]
pub struct LeftoverEntry {
    pub path: PathBuf,
    pub parent_label: String,
    pub name: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub idle_days: u64,
}

/// 系统、驱动、开发工具及已由 Roomy/CizhenyuClean 单独处理的目录白名单
fn never_suggest_names() -> HashSet<&'static str> {
    [
        "microsoft", "windows", "packages", "temp", "programs", "publishers", "comms",
        "connecteddevicesplatform", "d3dscache", "crashdumps", "isolatedstorage", "virtualstore",
        "placeholdertilelogofolder", "package cache", "microsoft help", "microsoft_corporation",
        "microsoftedge", "history", "application data", "nvidia", "nvidia corporation", "amd",
        "ati", "intel", "realtek", "npm", "npm-cache", "pip", "yarn", "nuget", "pnpm",
        "pnpm-cache", "node-gyp", "python", "java", "sun", "oracle", "adobe", "google", "mozilla",
        "bravesoftware", "opera software", "vivaldi", "chromium", "steam", "discord", "spotify",
        "slack", "code", "battle.net", "epicgameslauncher", "electronic arts",
        "ubisoft game launcher", "riot games", "gog.com", "roomy", "roomclear", "cizhenyuclean", "framecalm",
        "squirreltemp", "downloaded installations", "elevateddiagnostics", "teams", "msteams",
    ]
    .into_iter()
    .collect()
}

fn normalize_name(s: &str) -> String {
    s.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}

fn push_name_tokens(set: &mut HashSet<String>, raw: &str) {
    let norm = normalize_name(raw);
    if norm.len() >= 3 {
        set.insert(norm);
    }
    for token in raw.split(|c: char| matches!(c, ' ' | '.' | '_' | '-' | '(' | ')' | ',')) {
        let w = normalize_name(token);
        if w.len() >= 4 {
            set.insert(w);
        }
    }
}

/// 收集 Windows 当前已安装软件的所有规范化名称
pub fn collect_installed_names() -> HashSet<String> {
    let mut names = HashSet::new();

    let uninstall_path = r"Software\Microsoft\Windows\CurrentVersion\Uninstall";
    let hives = [
        (RegKey::predef(HKEY_LOCAL_MACHINE), KEY_READ | KEY_WOW64_64KEY),
        (RegKey::predef(HKEY_LOCAL_MACHINE), KEY_READ | KEY_WOW64_32KEY),
        (RegKey::predef(HKEY_CURRENT_USER), KEY_READ),
    ];

    for (hive, flags) in hives {
        if let Ok(root) = hive.open_subkey_with_flags(uninstall_path, flags) {
            for key_name in root.enum_keys().filter_map(|k| k.ok()) {
                push_name_tokens(&mut names, &key_name);
                if let Ok(sub) = root.open_subkey_with_flags(&key_name, flags) {
                    if let Ok(val) = sub.get_value::<String, _>("DisplayName") {
                        push_name_tokens(&mut names, &val);
                    }
                    if let Ok(val) = sub.get_value::<String, _>("Publisher") {
                        push_name_tokens(&mut names, &val);
                    }
                    if let Ok(loc) = sub.get_value::<String, _>("InstallLocation") {
                        let cleaned = trim_trailing_sep(&loc);
                        if cleaned.len() > 3 {
                            if let Some(dir_name) = Path::new(&cleaned).file_name().and_then(|n| n.to_str()) {
                                push_name_tokens(&mut names, dir_name);
                            }
                        }
                    }
                }
            }
        }
    }

    // Microsoft Store 应用包（格式：Publisher.AppName_hash）
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let pkgs = Path::new(&local).join("Packages");
        if let Ok(entries) = fs::read_dir(pkgs) {
            for entry in entries.filter_map(|e| e.ok()) {
                if let Some(name) = entry.file_name().to_str() {
                    if let Some(prefix) = name.split('_').next() {
                        push_name_tokens(&mut names, prefix);
                    }
                }
            }
        }
    }

    // Program Files / Programs 目录直装软件
    for base in [
        std::env::var("ProgramFiles").ok(),
        std::env::var("ProgramFiles(x86)").ok(),
        std::env::var("LOCALAPPDATA")
            .ok()
            .map(|l| Path::new(&l).join("Programs").display().to_string()),
    ]
    .into_iter()
    .flatten()
    {
        if let Ok(entries) = fs::read_dir(base) {
            for entry in entries.filter_map(|e| e.ok()) {
                if let Some(name) = entry.file_name().to_str() {
                    push_name_tokens(&mut names, name);
                }
            }
        }
    }

    names
}

/// 判断目录名是否可能属于某个已安装软件
pub fn belongs_to_installed(folder_name: &str, installed: &HashSet<String>) -> bool {
    let n = normalize_name(folder_name);
    if n.len() < 4 {
        return true; // 过短无法可靠判断，安全起见一律不建议删除
    }
    installed
        .iter()
        .any(|name| (name.len() >= 4 && n.contains(name.as_str())) || name.contains(n.as_str()))
}

fn measure_with_newest(dir: &Path) -> (u64, u64, SystemTime) {
    let mut size = 0u64;
    let mut files = 0u64;
    let mut newest = fs::metadata(dir)
        .and_then(|m| m.modified())
        .unwrap_or(SystemTime::UNIX_EPOCH);

    let mut it = WalkDir::new(dir).follow_links(false).into_iter();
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
            size = size.saturating_add(meta.len());
            files = files.saturating_add(1);
            if let Ok(mtime) = meta.modified() {
                if mtime > newest {
                    newest = mtime;
                }
            }
        }
    }

    (size, files, newest)
}

/// 扫描 Local/Roaming 下的疑似已卸载软件残留目录
pub fn find_leftovers(protected_sources: &HashSet<String>) -> Vec<LeftoverEntry> {
    let installed = collect_installed_names();
    let never = never_suggest_names();
    let now = SystemTime::now();
    let cutoff = now.checked_sub(Duration::from_secs(MIN_IDLE_DAYS * 24 * 3600));

    let roots = [
        ("Local", std::env::var("LOCALAPPDATA").ok()),
        ("Roaming", std::env::var("APPDATA").ok()),
    ];

    let mut results = Vec::new();
    for (parent_label, maybe_root) in roots {
        let Some(root_str) = maybe_root else {
            continue;
        };
        let root = Path::new(&root_str);
        let Ok(entries) = fs::read_dir(root) else {
            continue;
        };
        for entry in entries.filter_map(|e| e.ok()) {
            let path = entry.path();
            if !path.is_dir() || is_reparse_point(&path) {
                continue;
            }
            let norm_path = trim_trailing_sep(&path.to_string_lossy()).to_lowercase();
            if protected_sources.contains(&norm_path) {
                continue;
            }
            let Some(name_str) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let name = name_str.to_string();
            if never.contains(name.to_lowercase().as_str()) {
                continue;
            }
            if belongs_to_installed(&name, &installed) {
                continue;
            }
            let (size_bytes, file_count, newest) = measure_with_newest(&path);
            if size_bytes < MIN_LEFTOVER_BYTES {
                continue;
            }
            if let Some(c) = cutoff {
                if newest > c {
                    continue;
                }
            }
            let idle_days = now
                .duration_since(newest)
                .map(|d| d.as_secs() / 86400)
                .unwrap_or(MIN_IDLE_DAYS);

            results.push(LeftoverEntry {
                path,
                parent_label: parent_label.to_string(),
                name,
                size_bytes,
                file_count,
                idle_days,
            });
        }
    }

    results.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    results
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn installed_name_matching_is_conservative() {
        let mut installed = HashSet::new();
        push_name_tokens(&mut installed, "Google Chrome");
        assert!(belongs_to_installed("Google", &installed));
        assert!(belongs_to_installed("ChromeData", &installed));
        assert!(belongs_to_installed("ab", &installed)); // 过短一律保护
        assert!(!belongs_to_installed("SomeVeryOldRemovedApp", &installed));
    }
}
