//! 开源 YARA 规则库在线更新与本地导入管理
//!
//! 从公开可信的开源安全社区仓库（如 Neo23x0/signature-base）拉取 `.yar` 规则，
//! 每个规则文件均先经 `yara_x::Compiler` 独立沙盒编译校验通过后才原子落盘，
//! 避免损坏或不兼容规则影响主扫描引擎。

use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use yara_x::Compiler;

use crate::core::error::{RoomError, RoomResult};
use crate::core::security::yara_engine::{custom_rules_dir, reload_rules_bundle};

const MAX_RULE_FILE_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuleSourceStatus {
    pub id: String,
    pub name: String,
    pub url: String,
    pub ok: bool,
    pub rule_count: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RulesUpdateReport {
    pub updated_at: String,
    pub succeeded: usize,
    pub failed: usize,
    pub total_community_rules: usize,
    pub sources: Vec<RuleSourceStatus>,
}

struct CommunityRuleFeed {
    id: &'static str,
    name: &'static str,
    file_name: &'static str,
    url: &'static str,
}

/// 精选公开免费、与 YARA-X 高兼容的开源规则源（Neo23x0/signature-base）
const COMMUNITY_FEEDS: &[CommunityRuleFeed] = &[
    CommunityRuleFeed {
        id: "neo23x0_powershell",
        name: "Neo23x0 · PowerShell 恶意脚本特征",
        file_name: "neo23x0_gen_powershell.yar",
        url: "https://raw.githubusercontent.com/Neo23x0/signature-base/master/yara/gen_powershell_susp.yar",
    },
    CommunityRuleFeed {
        id: "neo23x0_ransomware",
        name: "Neo23x0 · 勒索软件通用特征",
        file_name: "neo23x0_gen_ransomware.yar",
        url: "https://raw.githubusercontent.com/Neo23x0/signature-base/master/yara/gen_ransomware.yar",
    },
    CommunityRuleFeed {
        id: "neo23x0_stealers",
        name: "Neo23x0 · 信息窃密器（Infostealer）特征",
        file_name: "neo23x0_crime_stealers.yar",
        url: "https://raw.githubusercontent.com/Neo23x0/signature-base/master/yara/crime_stealers.yar",
    },
    CommunityRuleFeed {
        id: "neo23x0_webshells",
        name: "Neo23x0 · 常见 WebShell 后门特征",
        file_name: "neo23x0_gen_webshells.yar",
        url: "https://raw.githubusercontent.com/Neo23x0/signature-base/master/yara/gen_webshells.yar",
    },
];

pub fn community_rules_dir() -> PathBuf {
    custom_rules_dir().join("community")
}

fn manifest_path() -> PathBuf {
    custom_rules_dir().join("rules_manifest.json")
}

/// 读取最近一次在线更新记录
pub fn load_last_update_report() -> Option<RulesUpdateReport> {
    let bytes = fs::read(manifest_path()).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn save_update_report(report: &RulesUpdateReport) {
    let path = manifest_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(data) = serde_json::to_vec_pretty(report) {
        let tmp = path.with_file_name(format!("rules_manifest.{}.tmp", Uuid::new_v4().simple()));
        if let Ok(mut f) = File::create(&tmp) {
            if f.write_all(&data).is_ok() && f.sync_all().is_ok() {
                let _ = fs::rename(&tmp, &path);
                return;
            }
        }
        let _ = fs::remove_file(&tmp);
    }
}

fn count_rules_in_source(src: &str) -> usize {
    src.lines()
        .filter(|l| {
            let t = l.trim_start();
            t.starts_with("rule ") || t.starts_with("private rule ")
        })
        .count()
}

/// 原子写入经过 YARA-X 编译校验的规则文件
fn validate_and_write_yara(dest: &Path, source: &str) -> RoomResult<usize> {
    let mut probe = Compiler::new();
    probe
        .add_source(source)
        .map_err(|e| RoomError::VerificationFailed(format!("YARA 语法校验未通过: {e}")))?;

    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    let unique = Uuid::new_v4().simple().to_string();
    let tmp = dest.with_file_name(format!(".{unique}.yar.tmp"));
    {
        let mut f = File::create(&tmp)?;
        f.write_all(source.as_bytes())?;
        f.sync_all()?;
    }
    if let Err(err) = fs::rename(&tmp, dest) {
        let _ = fs::remove_file(&tmp);
        return Err(err.into());
    }
    Ok(count_rules_in_source(source))
}

/// 一键在线拉取精选开源 YARA 规则库并热重载引擎
pub fn update_community_yara_rules() -> RoomResult<RulesUpdateReport> {
    let dir = community_rules_dir();
    fs::create_dir_all(&dir)?;

    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(18)))
        .user_agent("CizhenyuClean-Security/0.2")
        .build()
        .new_agent();

    let mut statuses = Vec::new();
    let mut succeeded = 0usize;
    let mut failed = 0usize;
    let mut total_rules = 0usize;

    for feed in COMMUNITY_FEEDS {
        let dest = dir.join(feed.file_name);
        match agent.get(feed.url).call() {
            Ok(mut resp) => match resp.body_mut().with_config().limit(MAX_RULE_FILE_BYTES).read_to_string() {
                Ok(text) => match validate_and_write_yara(&dest, &text) {
                    Ok(cnt) => {
                        succeeded += 1;
                        total_rules += cnt;
                        statuses.push(RuleSourceStatus {
                            id: feed.id.to_string(),
                            name: feed.name.to_string(),
                            url: feed.url.to_string(),
                            ok: true,
                            rule_count: cnt,
                            message: format!("校验通过，已更新 {cnt} 条规则"),
                        });
                    }
                    Err(e) => {
                        failed += 1;
                        statuses.push(RuleSourceStatus {
                            id: feed.id.to_string(),
                            name: feed.name.to_string(),
                            url: feed.url.to_string(),
                            ok: false,
                            rule_count: 0,
                            message: e.to_string(),
                        });
                    }
                },
                Err(e) => {
                    failed += 1;
                    statuses.push(RuleSourceStatus {
                        id: feed.id.to_string(),
                        name: feed.name.to_string(),
                        url: feed.url.to_string(),
                        ok: false,
                        rule_count: 0,
                        message: format!("读取响应失败: {e}"),
                    });
                }
            },
            Err(e) => {
                failed += 1;
                statuses.push(RuleSourceStatus {
                    id: feed.id.to_string(),
                    name: feed.name.to_string(),
                    url: feed.url.to_string(),
                    ok: false,
                    rule_count: 0,
                    message: format!("网络请求失败: {e}"),
                });
            }
        }
    }

    // 热重载全局 YARA-X 规则缓存
    let _ = reload_rules_bundle();

    let report = RulesUpdateReport {
        updated_at: Utc::now().to_rfc3339(),
        succeeded,
        failed,
        total_community_rules: total_rules,
        sources: statuses,
    };
    save_update_report(&report);
    Ok(report)
}

/// 导入本地 `.yar`/`.yara` 规则文件（先经 YARA-X 编译校验再复制并热重载）
pub fn import_local_yara_file(raw_src: &str) -> RoomResult<usize> {
    let src = Path::new(raw_src);
    if !src.exists() || !src.is_file() {
        return Err(RoomError::NotFound(raw_src.to_string()));
    }
    let meta = fs::metadata(src)?;
    if meta.len() > MAX_RULE_FILE_BYTES {
        return Err(RoomError::InvalidTarget("单个 YARA 规则文件不能超过 2 MB".into()));
    }
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if ext != "yar" && ext != "yara" {
        return Err(RoomError::InvalidTarget("仅支持导入 .yar 或 .yara 规则文件".into()));
    }
    let content = fs::read_to_string(src)?;
    let file_name = src
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("imported.yar");
    let dest = custom_rules_dir().join(file_name);
    let count = validate_and_write_yara(&dest, &content)?;
    reload_rules_bundle().map_err(RoomError::VerificationFailed)?;
    Ok(count)
}
