//! 多源云端威胁情报复核（MalwareBazaar + ThreatFox + 可选 VirusTotal v3 + 可选 Hybrid Analysis v2）
//!
//! 隐私红线：
//! - 默认永不自动联网，仅在用户手动点击「云端情报复核」时触发；
//! - 绝不上传用户任何文件内容，仅提交 64 位 SHA-256 哈希或告警证据中的外部域名/IP；
//! - API Key 仅存储在本地应用数据目录，返回给前端时强制脱敏掩码。

use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::core::error::{RoomError, RoomResult};
use crate::core::platform::detect_system_http_proxy;
use crate::core::registry::app_data_dir;
use crate::core::security::models::IntelConfigStatus;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredIntelConfig {
    #[serde(default)]
    virustotal_api_key: String,
    #[serde(default)]
    hybrid_analysis_api_key: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntelSourceCheck {
    /// "malwarebazaar" | "threatfox" | "virustotal" | "hybrid_analysis"
    pub provider: String,
    /// "malicious" | "benign" | "low_consensus" | "not_found" | "not_configured" | "skipped" | "auth_error" | "rate_limited" | "error"
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub malicious_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub threat_score: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub verdict_raw: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail_raw: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudIntelResult {
    pub queried_hash: String,
    pub hash_matched: bool,
    pub consensus_benign: bool,
    /// "malicious" | "benign" | "unknown"
    pub verdict_code: String,
    pub malware_family: Option<String>,
    pub malware_tags: Vec<String>,
    pub first_seen: Option<String>,
    pub ioc_queried: Option<String>,
    pub ioc_matched: bool,
    pub ioc_malware: Option<String>,
    pub vt_malicious: Option<u64>,
    pub vt_total: Option<u64>,
    pub vt_summary: Option<String>,
    pub ha_verdict: Option<String>,
    pub ha_threat_score: Option<u64>,
    pub ha_summary: Option<String>,
    pub sources: Vec<IntelSourceCheck>,
    pub verdict: String,
    pub detail: String,
}

fn config_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

fn config_file_path() -> PathBuf {
    app_data_dir().join("security_intel_config.json")
}

fn load_config_unlocked() -> StoredIntelConfig {
    let Ok(bytes) = fs::read(config_file_path()) else {
        return StoredIntelConfig::default();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn save_config_unlocked(cfg: &StoredIntelConfig) -> RoomResult<()> {
    let path = config_file_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let unique = Uuid::new_v4().simple().to_string();
    let tmp = path.with_file_name(format!("security_intel_config.{unique}.tmp"));
    let data = serde_json::to_vec_pretty(cfg)?;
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

fn mask_api_key(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 8 {
        return Some("****".to_string());
    }
    let head: String = chars[..4].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    Some(format!("{head}••••{tail}"))
}

fn to_status(cfg: &StoredIntelConfig) -> IntelConfigStatus {
    let vt_masked = mask_api_key(&cfg.virustotal_api_key);
    let ha_masked = mask_api_key(&cfg.hybrid_analysis_api_key);
    IntelConfigStatus {
        has_virustotal_key: vt_masked.is_some(),
        virustotal_key_masked: vt_masked,
        has_hybrid_analysis_key: ha_masked.is_some(),
        hybrid_analysis_key_masked: ha_masked,
    }
}

/// 获取当前云端情报 API Key 脱敏配置状态
pub fn get_intel_config_status() -> IntelConfigStatus {
    let _guard = config_lock().lock().unwrap_or_else(|e| e.into_inner());
    to_status(&load_config_unlocked())
}

/// 保存或清除 VirusTotal / Hybrid Analysis API Key（`None` 保持不变，`Some("")` 清除）
pub fn save_intel_config(
    virustotal_api_key: Option<String>,
    hybrid_analysis_api_key: Option<String>,
) -> RoomResult<IntelConfigStatus> {
    let _guard = config_lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut cfg = load_config_unlocked();
    if let Some(vt) = virustotal_api_key {
        let clean = vt.trim();
        if clean.len() > 256 || clean.chars().any(|c| c.is_control()) {
            return Err(RoomError::InvalidTarget("VirusTotal API Key 格式非法".into()));
        }
        cfg.virustotal_api_key = clean.to_string();
    }
    if let Some(ha) = hybrid_analysis_api_key {
        let clean = ha.trim();
        if clean.len() > 256 || clean.chars().any(|c| c.is_control()) {
            return Err(RoomError::InvalidTarget("Hybrid Analysis API Key 格式非法".into()));
        }
        cfg.hybrid_analysis_api_key = clean.to_string();
    }
    save_config_unlocked(&cfg)?;
    Ok(to_status(&cfg))
}

fn url_host_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)https?://([a-z0-9.\-]+)").unwrap())
}

/// 从命中证据文本中提取首个可查询的外部域名/IP（排除 localhost/内网）
pub fn extract_external_ioc(evidence: &str) -> Option<String> {
    for caps in url_host_regex().captures_iter(evidence) {
        let host = caps.get(1)?.as_str().trim().to_lowercase();
        if host.is_empty()
            || host == "localhost"
            || host.starts_with("127.")
            || host.starts_with("192.168.")
            || host.starts_with("10.")
            || host.ends_with(".local")
        {
            continue;
        }
        return Some(host);
    }
    None
}

/// 对指定 SHA-256 哈希（及可选证据中的外部域名/IP）执行多源云端情报交叉复核
pub fn query_cloud_intel(sha256: &str, evidence: Option<&str>) -> RoomResult<CloudIntelResult> {
    let hash_clean = sha256.trim().to_lowercase();
    if hash_clean.len() != 64 || !hash_clean.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(RoomError::InvalidTarget("无效的 SHA-256 哈希".into()));
    }

    let cfg = {
        let _guard = config_lock().lock().unwrap_or_else(|e| e.into_inner());
        load_config_unlocked()
    };

    let mut builder = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(15)))
        .user_agent("RoomClear-Security/0.3")
        .http_status_as_error(false);
    if let Some(proxy_url) = detect_system_http_proxy() {
        if let Ok(proxy) = ureq::Proxy::new(&proxy_url) {
            builder = builder.proxy(Some(proxy));
        }
    }
    let agent = builder.build().new_agent();

    let mut hash_matched = false;
    let mut benign_signals = 0u32;
    let mut malware_family: Option<String> = None;
    let mut malware_tags: Vec<String> = Vec::new();
    let mut first_seen: Option<String> = None;
    let mut notes = Vec::new();
    let mut sources: Vec<IntelSourceCheck> = Vec::new();

    // 1. MalwareBazaar 免费哈希查询（不上传文件本体）
    let mut mb_check = IntelSourceCheck {
        provider: "malwarebazaar".into(),
        status: "not_found".into(),
        malicious_count: None,
        total_count: None,
        threat_score: None,
        verdict_raw: None,
        detail_raw: None,
    };
    match agent
        .post("https://mb-api.abuse.ch/api/v1/")
        .send_form([("query", "get_info"), ("hash", hash_clean.as_str())])
    {
        Ok(mut resp) => {
            if let Ok(body) = resp.body_mut().read_to_string() {
                if let Ok(json) = serde_json::from_str::<Value>(&body) {
                    let status = json
                        .get("query_status")
                        .and_then(|v| v.as_str())
                        .unwrap_or("unknown");
                    if status == "ok" {
                        hash_matched = true;
                        mb_check.status = "malicious".into();
                        if let Some(item) = json
                            .get("data")
                            .and_then(|d| d.as_array())
                            .and_then(|a| a.first())
                        {
                            malware_family = item
                                .get("signature")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            first_seen = item
                                .get("first_seen")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            if let Some(tags) = item.get("tags").and_then(|v| v.as_array()) {
                                malware_tags = tags
                                    .iter()
                                    .filter_map(|t| t.as_str().map(|s| s.to_string()))
                                    .collect();
                            }
                        }
                        mb_check.detail_raw = malware_family.clone();
                        notes.push(format!(
                            "MalwareBazaar: {}",
                            malware_family.as_deref().unwrap_or("malicious")
                        ));
                    } else if status == "hash_not_found" {
                        mb_check.status = "not_found".into();
                    } else {
                        mb_check.status = "error".into();
                        mb_check.detail_raw = Some(status.to_string());
                    }
                }
            }
        }
        Err(e) => {
            mb_check.status = "error".into();
            mb_check.detail_raw = Some(e.to_string());
        }
    }
    sources.push(mb_check);

    // 2. ThreatFox 外部 C2 域名/IP 查询
    let ioc_queried = evidence.and_then(extract_external_ioc);
    let mut ioc_matched = false;
    let mut ioc_malware: Option<String> = None;

    let mut tf_check = IntelSourceCheck {
        provider: "threatfox".into(),
        status: if ioc_queried.is_some() {
            "not_found".into()
        } else {
            "skipped".into()
        },
        malicious_count: None,
        total_count: None,
        threat_score: None,
        verdict_raw: ioc_queried.clone(),
        detail_raw: None,
    };

    if let Some(ref host) = ioc_queried {
        let payload = serde_json::json!({
            "query": "search_ioc",
            "search_term": host,
        });
        match agent
            .post("https://threatfox-api.abuse.ch/api/v1/")
            .header("Content-Type", "application/json")
            .send(payload.to_string())
        {
            Ok(mut resp) => {
                if let Ok(body) = resp.body_mut().read_to_string() {
                    if let Ok(json) = serde_json::from_str::<Value>(&body) {
                        if json.get("query_status").and_then(|v| v.as_str()) == Some("ok") {
                            ioc_matched = true;
                            ioc_malware = json
                                .get("data")
                                .and_then(|d| d.as_array())
                                .and_then(|a| a.first())
                                .and_then(|item| item.get("malware_printable"))
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            tf_check.status = "malicious".into();
                            tf_check.detail_raw = ioc_malware.clone();
                            notes.push(format!("ThreatFox: {host}"));
                        } else {
                            tf_check.status = "not_found".into();
                        }
                    }
                }
            }
            Err(e) => {
                tf_check.status = "error".into();
                tf_check.detail_raw = Some(e.to_string());
            }
        }
    }
    sources.push(tf_check);

    // 3. VirusTotal API v3（仅查 SHA-256，支持多引擎加权共识防误报）
    let mut vt_malicious: Option<u64> = None;
    let mut vt_total: Option<u64> = None;
    let mut vt_summary: Option<String> = None;
    let mut vt_check = IntelSourceCheck {
        provider: "virustotal".into(),
        status: "not_configured".into(),
        malicious_count: None,
        total_count: None,
        threat_score: None,
        verdict_raw: None,
        detail_raw: None,
    };

    if !cfg.virustotal_api_key.is_empty() {
        let url = format!("https://www.virustotal.com/api/v3/files/{hash_clean}");
        match agent
            .get(&url)
            .header("x-apikey", &cfg.virustotal_api_key)
            .call()
        {
            Ok(mut resp) => {
                let code = resp.status().as_u16();
                if code == 200 {
                    if let Ok(body) = resp.body_mut().read_to_string() {
                        if let Ok(json) = serde_json::from_str::<Value>(&body) {
                            let attrs = json.pointer("/data/attributes");
                            let stats = attrs.and_then(|a| a.get("last_analysis_stats"));
                            let mal = stats
                                .and_then(|s| s.get("malicious"))
                                .and_then(|v| v.as_u64())
                                .unwrap_or(0);
                            let susp = stats
                                .and_then(|s| s.get("suspicious"))
                                .and_then(|v| v.as_u64())
                                .unwrap_or(0);
                            let harmless = stats
                                .and_then(|s| s.get("harmless"))
                                .and_then(|v| v.as_u64())
                                .unwrap_or(0);
                            let undetected = stats
                                .and_then(|s| s.get("undetected"))
                                .and_then(|v| v.as_u64())
                                .unwrap_or(0);
                            let total = mal + susp + harmless + undetected;
                            let sig_verified = attrs
                                .and_then(|a| a.pointer("/signature_info/verified"))
                                .and_then(|v| v.as_str())
                                .map(|s| s.eq_ignore_ascii_case("Signed"))
                                .unwrap_or(false);

                            vt_malicious = Some(mal);
                            vt_total = Some(total);
                            vt_check.malicious_count = Some(mal);
                            vt_check.total_count = Some(total);

                            if mal >= 5 {
                                hash_matched = true;
                                vt_check.status = "malicious".into();
                            } else if (mal == 0 && total > 0) || (mal <= 2 && sig_verified) {
                                benign_signals += 1;
                                vt_check.status = "benign".into();
                            } else {
                                vt_check.status = "low_consensus".into();
                            }
                            vt_summary = Some(format!("{mal}/{total}"));
                            notes.push(format!("VirusTotal: {mal}/{total}"));
                        }
                    }
                } else if code == 404 {
                    vt_check.status = "not_found".into();
                } else if code == 401 || code == 403 {
                    vt_check.status = "auth_error".into();
                } else if code == 429 {
                    vt_check.status = "rate_limited".into();
                } else {
                    vt_check.status = "error".into();
                    vt_check.detail_raw = Some(format!("HTTP {code}"));
                }
            }
            Err(e) => {
                vt_check.status = "error".into();
                vt_check.detail_raw = Some(e.to_string());
            }
        }
    }
    sources.push(vt_check);

    // 4. Hybrid Analysis API v2（仅查 SHA-256 历史沙箱评分与裁决）
    let mut ha_verdict: Option<String> = None;
    let mut ha_threat_score: Option<u64> = None;
    let mut ha_summary: Option<String> = None;
    let mut ha_check = IntelSourceCheck {
        provider: "hybrid_analysis".into(),
        status: "not_configured".into(),
        malicious_count: None,
        total_count: None,
        threat_score: None,
        verdict_raw: None,
        detail_raw: None,
    };

    if !cfg.hybrid_analysis_api_key.is_empty() {
        let url = format!("https://www.hybrid-analysis.com/api/v2/search/hash?hash={hash_clean}");
        match agent
            .get(&url)
            .header("api-key", &cfg.hybrid_analysis_api_key)
            .header("User-Agent", "Falcon Sandbox")
            .call()
        {
            Ok(mut resp) => {
                let code = resp.status().as_u16();
                if code == 200 {
                    if let Ok(body) = resp.body_mut().read_to_string() {
                        if let Ok(json) = serde_json::from_str::<Value>(&body) {
                            if let Some(arr) = json.as_array() {
                                if let Some(first) = arr.first() {
                                    let verdict_str = first
                                        .get("verdict")
                                        .and_then(|v| v.as_str())
                                        .unwrap_or("no verdict")
                                        .to_string();
                                    let score = first.get("threat_score").and_then(|v| v.as_u64());
                                    let vx_family = first.get("vx_family").and_then(|v| v.as_str());

                                    if verdict_str.eq_ignore_ascii_case("malicious")
                                        || score.unwrap_or(0) >= 70
                                    {
                                        hash_matched = true;
                                        ha_check.status = "malicious".into();
                                        if malware_family.is_none() {
                                            malware_family = vx_family.map(|s| s.to_string());
                                        }
                                    } else if verdict_str.eq_ignore_ascii_case("whitelisted")
                                        || verdict_str.eq_ignore_ascii_case("no specific threat")
                                    {
                                        benign_signals += 1;
                                        ha_check.status = "benign".into();
                                    } else {
                                        ha_check.status = "low_consensus".into();
                                    }

                                    ha_verdict = Some(verdict_str.clone());
                                    ha_threat_score = score;
                                    ha_check.verdict_raw = Some(verdict_str.clone());
                                    ha_check.threat_score = score;
                                    ha_summary = Some(verdict_str.clone());
                                    notes.push(format!("Hybrid Analysis: {verdict_str}"));
                                } else {
                                    ha_check.status = "not_found".into();
                                }
                            }
                        }
                    }
                } else if code == 401 || code == 403 {
                    ha_check.status = "auth_error".into();
                } else if code == 429 {
                    ha_check.status = "rate_limited".into();
                } else {
                    ha_check.status = "error".into();
                    ha_check.detail_raw = Some(format!("HTTP {code}"));
                }
            }
            Err(e) => {
                ha_check.status = "error".into();
                ha_check.detail_raw = Some(e.to_string());
            }
        }
    }
    sources.push(ha_check);

    let consensus_benign = !hash_matched && !ioc_matched && benign_signals > 0;
    let verdict_code = if hash_matched || ioc_matched {
        "malicious".to_string()
    } else if consensus_benign {
        "benign".to_string()
    } else {
        "unknown".to_string()
    };

    Ok(CloudIntelResult {
        queried_hash: hash_clean,
        hash_matched,
        consensus_benign,
        verdict_code: verdict_code.clone(),
        malware_family,
        malware_tags,
        first_seen,
        ioc_queried,
        ioc_matched,
        ioc_malware,
        vt_malicious,
        vt_total,
        vt_summary,
        ha_verdict,
        ha_threat_score,
        ha_summary,
        sources,
        verdict: verdict_code,
        detail: notes.join(" | "),
    })
}
