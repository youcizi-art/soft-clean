//! 免费云端威胁情报复核（MalwareBazaar 仅哈希查询 + ThreatFox C2 域名/IP 查询）
//!
//! 隐私红线：
//! - 默认永不自动联网，仅在用户手动点击「云端情报复核」时触发；
//! - 绝不上传用户任何文件内容，仅提交 64 位 SHA-256 哈希或告警证据中的外部域名/IP。

use std::sync::OnceLock;
use std::time::Duration;

use regex::Regex;
use serde::Serialize;
use serde_json::Value;

use crate::core::error::{RoomError, RoomResult};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudIntelResult {
    pub queried_hash: String,
    pub hash_matched: bool,
    pub malware_family: Option<String>,
    pub malware_tags: Vec<String>,
    pub first_seen: Option<String>,
    pub ioc_queried: Option<String>,
    pub ioc_matched: bool,
    pub ioc_malware: Option<String>,
    pub verdict: String,
    pub detail: String,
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

/// 对指定 SHA-256 哈希（及可选证据中的外部域名/IP）执行免费云端情报交叉复核
pub fn query_cloud_intel(sha256: &str, evidence: Option<&str>) -> RoomResult<CloudIntelResult> {
    let hash_clean = sha256.trim().to_lowercase();
    if hash_clean.len() != 64 || !hash_clean.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(RoomError::InvalidTarget("无效的 SHA-256 哈希".into()));
    }

    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(12)))
        .user_agent("CizhenyuClean-Security/0.2")
        .build()
        .new_agent();

    // 1. MalwareBazaar 免费哈希查询（不上传文件本体）
    let mut hash_matched = false;
    let mut malware_family: Option<String> = None;
    let mut malware_tags: Vec<String> = Vec::new();
    let mut first_seen: Option<String> = None;
    let mut notes = Vec::new();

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
                        notes.push(format!(
                            "MalwareBazaar 命中已知恶意样本（家族：{}）",
                            malware_family.as_deref().unwrap_or("未分类")
                        ));
                    } else if status == "hash_not_found" {
                        notes.push("MalwareBazaar 未收录该文件 SHA-256".into());
                    } else {
                        notes.push(format!("MalwareBazaar 返回状态：{status}"));
                    }
                }
            }
        }
        Err(e) => {
            notes.push(format!("MalwareBazaar 查询失败：{e}"));
        }
    }

    // 2. 若证据中存在外部域名/IP，联动 ThreatFox 查询已知 C2 IOC
    let ioc_queried = evidence.and_then(extract_external_ioc);
    let mut ioc_matched = false;
    let mut ioc_malware: Option<String> = None;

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
                            notes.push(format!(
                                "ThreatFox 命中恶意 C2/IOC 域名 {host}（关联：{}）",
                                ioc_malware.as_deref().unwrap_or("未知恶意活动")
                            ));
                        } else {
                            notes.push(format!("ThreatFox 未收录域名 {host}"));
                        }
                    }
                }
            }
            Err(e) => {
                notes.push(format!("ThreatFox 查询失败：{e}"));
            }
        }
    }

    let verdict = if hash_matched || ioc_matched {
        "云端威胁情报确认命中恶意特征！".to_string()
    } else {
        "云端公开恶意库未命中（仍需结合本地 AI 静态证据审阅）".to_string()
    };

    Ok(CloudIntelResult {
        queried_hash: hash_clean,
        hash_matched,
        malware_family,
        malware_tags,
        first_seen,
        ioc_queried,
        ioc_matched,
        ioc_malware,
        verdict,
        detail: notes.join("；"),
    })
}
