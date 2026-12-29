//! Steam 游戏库解析（借鉴 Roomy Steam.cs）
//!
//! 解析 Steam `libraryfolders.vdf` 与 `appmanifest_*.acf`，识别超过 60 天未游玩
//! 或从未游玩且体积 >= 1 GB 的已安装游戏。卸载交由 `steam://uninstall/<appid>` 执行。

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
use winreg::RegKey;

use crate::core::safe_fs::trim_trailing_sep;

const REDISTRIBUTABLES_APP_ID: &str = "228980";
pub const MIN_GAME_BYTES: u64 = 1024 * 1024 * 1024;
pub const MIN_IDLE_DAYS: u64 = 60;

#[derive(Debug, Clone)]
pub struct SteamGame {
    pub app_id: String,
    pub name: String,
    pub size_bytes: u64,
    pub last_played_epoch: Option<u64>,
    pub install_path: PathBuf,
}

fn find_steam_root() -> Option<PathBuf> {
    if let Ok(hkcu) = RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(r"Software\Valve\Steam", KEY_READ) {
        if let Ok(p) = hkcu.get_value::<String, _>("SteamPath") {
            let path = PathBuf::from(p.replace('/', "\\"));
            if path.exists() {
                return Some(path);
            }
        }
    }
    if let Ok(hklm) = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey_with_flags(r"SOFTWARE\WOW6432Node\Valve\Steam", KEY_READ)
    {
        if let Ok(p) = hklm.get_value::<String, _>("InstallPath") {
            let path = PathBuf::from(p);
            if path.exists() {
                return Some(path);
            }
        }
    }
    let default = PathBuf::from(r"C:\Program Files (x86)\Steam");
    default.exists().then_some(default)
}

/// 从 VDF/ACF 文本中提取 `"key"   "value"` 键值对（大小写不敏感）
fn extract_vdf_value(text: &str, target_key: &str) -> Option<String> {
    for line in text.lines() {
        let mut parts = Vec::new();
        let mut chars = line.chars().peekable();
        while let Some(ch) = chars.next() {
            if ch == '"' {
                let mut buf = String::new();
                while let Some(c) = chars.next() {
                    if c == '\\' {
                        if let Some(next) = chars.next() {
                            buf.push(next);
                        }
                    } else if c == '"' {
                        break;
                    } else {
                        buf.push(c);
                    }
                }
                parts.push(buf);
                if parts.len() == 2 {
                    break;
                }
            }
        }
        if parts.len() == 2 && parts[0].eq_ignore_ascii_case(target_key) {
            return Some(parts[1].clone());
        }
    }
    None
}

/// 读取所有有效 Steam 游戏库目录
pub fn steam_libraries() -> Vec<PathBuf> {
    let mut libs = Vec::new();
    let mut seen = HashSet::new();

    let Some(root) = find_steam_root() else {
        return libs;
    };
    let push_lib = |p: PathBuf, list: &mut Vec<PathBuf>, set: &mut HashSet<String>| {
        if !p.exists() {
            return;
        }
        let norm = trim_trailing_sep(&p.to_string_lossy()).to_lowercase();
        if set.insert(norm) {
            list.push(p);
        }
    };

    push_lib(root.clone(), &mut libs, &mut seen);

    let vdf_path = root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(text) = fs::read_to_string(vdf_path) {
        for line in text.lines() {
            if let Some(val) = extract_vdf_value(line, "path") {
                push_lib(PathBuf::from(val), &mut libs, &mut seen);
            }
        }
    }

    libs
}

/// 解析指定库列表中真实已安装的游戏（按 AppId 去重，保留最近游玩副本）
pub fn games_in_libraries(libraries: &[PathBuf]) -> Vec<SteamGame> {
    let mut by_id: HashMap<String, SteamGame> = HashMap::new();

    for lib in libraries {
        let apps = lib.join("steamapps");
        let Ok(entries) = fs::read_dir(&apps) else {
            continue;
        };
        for entry in entries.filter_map(|e| e.ok()) {
            let file_name = entry.file_name().to_string_lossy().to_lowercase();
            if !file_name.starts_with("appmanifest_") || !file_name.ends_with(".acf") {
                continue;
            }
            let Ok(text) = fs::read_to_string(entry.path()) else {
                continue;
            };
            let Some(app_id) = extract_vdf_value(&text, "appid") else {
                continue;
            };
            if app_id == REDISTRIBUTABLES_APP_ID {
                continue;
            }
            let Some(name) = extract_vdf_value(&text, "name") else {
                continue;
            };
            let Some(dir) = extract_vdf_value(&text, "installdir") else {
                continue;
            };
            let install_path = apps.join("common").join(&dir);
            if !install_path.exists() {
                continue;
            }
            let size_bytes = extract_vdf_value(&text, "SizeOnDisk")
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(0);
            let last_played_epoch = extract_vdf_value(&text, "LastPlayed")
                .and_then(|v| v.parse::<u64>().ok())
                .filter(|&t| t > 0);

            let game = SteamGame {
                app_id: app_id.clone(),
                name,
                size_bytes,
                last_played_epoch,
                install_path,
            };

            match by_id.get(&app_id) {
                Some(existing)
                    if existing.last_played_epoch.unwrap_or(0)
                        >= game.last_played_epoch.unwrap_or(0) => {}
                _ => {
                    by_id.insert(app_id, game);
                }
            }
        }
    }

    by_id.into_values().collect()
}

/// 筛选体积 >= 1 GB 且超过 60 天未游玩（或从未游玩）的 Steam 游戏
pub fn dormant_steam_games() -> Vec<(SteamGame, Option<u64>)> {
    let now_epoch = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let cutoff_epoch = now_epoch.saturating_sub(MIN_IDLE_DAYS * 86400);

    let mut list: Vec<(SteamGame, Option<u64>)> = games_in_libraries(&steam_libraries())
        .into_iter()
        .filter(|g| g.size_bytes >= MIN_GAME_BYTES)
        .filter_map(|g| match g.last_played_epoch {
            Some(lp) if lp > cutoff_epoch => None,
            Some(lp) => Some((g, Some(now_epoch.saturating_sub(lp) / 86400))),
            None => Some((g, None)),
        })
        .collect();

    list.sort_by(|a, b| b.0.size_bytes.cmp(&a.0.size_bytes));
    list
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn parses_steam_acf_and_dedupes_by_last_played() {
        let tmp = TempDir::new().unwrap();
        let lib1 = tmp.path().join("lib1");
        let lib2 = tmp.path().join("lib2");
        fs::create_dir_all(lib1.join("steamapps").join("common").join("CoolGame")).unwrap();
        fs::create_dir_all(lib2.join("steamapps").join("common").join("CoolGame")).unwrap();

        let acf1 = r#"
"AppState"
{
    "appid"      "12345"
    "name"       "Cool Game"
    "installdir" "CoolGame"
    "SizeOnDisk" "5368709120"
    "LastPlayed" "1000"
}
"#;
        let acf2 = r#"
"AppState"
{
    "appid"      "12345"
    "name"       "Cool Game"
    "installdir" "CoolGame"
    "SizeOnDisk" "5368709120"
    "LastPlayed" "2000"
}
"#;
        fs::write(lib1.join("steamapps").join("appmanifest_12345.acf"), acf1).unwrap();
        fs::write(lib2.join("steamapps").join("appmanifest_12345.acf"), acf2).unwrap();

        let games = games_in_libraries(&[lib1, lib2]);
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].last_played_epoch, Some(2000));
        assert_eq!(games[0].size_bytes, 5_368_709_120);
    }
}
