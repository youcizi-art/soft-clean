//! LLM 二阶段上下文语义复核模块（借鉴 Lakera Two-Stage Detection 与 Google GTI Gemini 降噪）
//!
//! 设计原则：
//! - 默认永不自动触发，仅在用户主动点击「AI 语义复核」时调用；
//! - 严守隐私红线：绝不上传整份文件，仅截取命中行附近 ±20 行（上限 3000 字符）并对常见密钥/Token 自动脱敏；
//! - 统一采用 OpenAI Chat Completions 协议，一套代码同时兼容 OpenAI / DeepSeek / OpenRouter / 硅基流动 / 本地 Ollama。

use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::core::error::{RoomError, RoomResult};
use crate::core::platform::detect_system_http_proxy;
use crate::core::registry::app_data_dir;
use crate::core::security::ai_analyzer::decode_text_bytes;
use crate::core::security::models::{LlmConfigStatus, LlmReviewResult};

const MAX_SNIPPET_CHARS: usize = 3000;
const CONTEXT_RADIUS_LINES: usize = 20;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredLlmConfig {
    #[serde(default)]
    endpoint: String,
    #[serde(default)]
    model: String,
    #[serde(default)]
    api_key: String,
}

fn llm_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

fn llm_config_path() -> PathBuf {
    app_data_dir().join("security_llm_config.json")
}

fn load_unlocked() -> StoredLlmConfig {
    let Ok(bytes) = fs::read(llm_config_path()) else {
        return StoredLlmConfig::default();
    };
    serde_json::from_slice(&bytes).unwrap_or_default()
}

fn save_unlocked(cfg: &StoredLlmConfig) -> RoomResult<()> {
    let path = llm_config_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let unique = Uuid::new_v4().simple().to_string();
    let tmp = path.with_file_name(format!("security_llm_config.{unique}.tmp"));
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

fn mask_key(raw: &str) -> Option<String> {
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

fn is_local_endpoint(endpoint: &str) -> bool {
    let lower = endpoint.to_lowercase();
    lower.starts_with("http://localhost")
        || lower.starts_with("http://127.0.0.1")
        || lower.starts_with("http://[::1]")
}

fn to_status(cfg: &StoredLlmConfig) -> LlmConfigStatus {
    let masked = mask_key(&cfg.api_key);
    let configured = !cfg.endpoint.trim().is_empty()
        && !cfg.model.trim().is_empty()
        && (masked.is_some() || is_local_endpoint(&cfg.endpoint));
    LlmConfigStatus {
        configured,
        endpoint: cfg.endpoint.clone(),
        model: cfg.model.clone(),
        has_api_key: masked.is_some(),
        api_key_masked: masked,
    }
}

/// 获取 LLM 二阶段语义复核引擎的脱敏配置状态
pub fn get_llm_config_status() -> LlmConfigStatus {
    let _guard = llm_lock().lock().unwrap_or_else(|e| e.into_inner());
    to_status(&load_unlocked())
}

/// 保存或清除 LLM 复核配置（`api_key = None` 保持原密钥，`Some("")` 清除）
pub fn save_llm_config(
    endpoint: String,
    model: String,
    api_key: Option<String>,
) -> RoomResult<LlmConfigStatus> {
    let clean_ep = endpoint.trim().trim_end_matches('/').to_string();
    let clean_model = model.trim().to_string();

    if !clean_ep.is_empty()
        && !clean_ep.starts_with("https://")
        && !clean_ep.starts_with("http://localhost")
        && !clean_ep.starts_with("http://127.0.0.1")
        && !clean_ep.starts_with("http://[::1]")
    {
        return Err(RoomError::InvalidTarget(
            "远程 API 地址必须使用 HTTPS（本地 Ollama 允许 http://localhost / 127.0.0.1）".into(),
        ));
    }
    if clean_ep.len() > 256 || clean_model.len() > 128 {
        return Err(RoomError::InvalidTarget("API 地址或模型名称长度超限".into()));
    }

    let _guard = llm_lock().lock().unwrap_or_else(|e| e.into_inner());
    let mut cfg = load_unlocked();
    cfg.endpoint = clean_ep;
    cfg.model = clean_model;
    if let Some(key) = api_key {
        let clean_key = key.trim();
        if clean_key.len() > 512 || clean_key.chars().any(|c| c.is_control()) {
            return Err(RoomError::InvalidTarget("LLM API Key 格式非法".into()));
        }
        cfg.api_key = clean_key.to_string();
    }
    save_unlocked(&cfg)?;
    Ok(to_status(&cfg))
}

fn secret_redact_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)(sk-[a-z0-9_-]{16,}|gh[pousr]_[a-z0-9]{20,}|AIza[0-9A-Za-z_-]{25,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._\-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]{0,1600}-----END [A-Z ]*PRIVATE KEY-----)",
        )
        .unwrap()
    })
}

/// 仅提取命中行附近 ±20 行上下文（最多 3000 字符）并对常见密钥/私钥脱敏
pub fn extract_and_redact_snippet(content: &str, line_number: Option<usize>) -> String {
    let lines: Vec<&str> = content.lines().collect();
    let raw = if lines.is_empty() {
        String::new()
    } else {
        let center = line_number.unwrap_or(1).saturating_sub(1).min(lines.len() - 1);
        let start = center.saturating_sub(CONTEXT_RADIUS_LINES);
        let end = (center + CONTEXT_RADIUS_LINES + 1).min(lines.len());
        lines[start..end]
            .iter()
            .enumerate()
            .map(|(idx, line)| format!("{:>4} | {line}", start + idx + 1))
            .collect::<Vec<_>>()
            .join("\n")
    };

    let redacted = secret_redact_regex()
        .replace_all(&raw, "[REDACTED_SECRET]")
        .into_owned();
    redacted.chars().take(MAX_SNIPPET_CHARS).collect()
}

fn build_chat_completions_url(endpoint: &str) -> String {
    let ep = endpoint.trim_end_matches('/');
    if ep.ends_with("/chat/completions") {
        ep.to_string()
    } else if ep.ends_with("/v1") {
        format!("{ep}/chat/completions")
    } else {
        format!("{ep}/v1/chat/completions")
    }
}

/// 解析 LLM 返回的 JSON 裁决（兼容 Markdown 代码块包裹）
fn parse_llm_verdict_json(raw: &str, model_used: &str) -> RoomResult<LlmReviewResult> {
    let trimmed = raw.trim();
    let json_slice = if let Some(start) = trimmed.find('{') {
        if let Some(end) = trimmed.rfind('}') {
            &trimmed[start..=end]
        } else {
            trimmed
        }
    } else {
        trimmed
    };

    let parsed: Value = serde_json::from_str(json_slice)
        .map_err(|_| RoomError::VerificationFailed("LLM 返回内容不是有效 JSON 裁决格式".into()))?;

    let verdict_raw = parsed
        .get("verdict")
        .and_then(|v| v.as_str())
        .unwrap_or("suspicious")
        .trim()
        .to_lowercase();
    let verdict = match verdict_raw.as_str() {
        "malicious" | "benign" | "suspicious" => verdict_raw,
        _ => "suspicious".to_string(),
    };
    let confidence = parsed
        .get("confidence")
        .and_then(|v| v.as_u64())
        .map(|n| n.min(100) as u8)
        .unwrap_or(60);
    let summary = parsed
        .get("summary")
        .and_then(|v| v.as_str())
        .unwrap_or("AI 语义复核完成")
        .trim()
        .to_string();
    let reason = parsed
        .get("reason")
        .and_then(|v| v.as_str())
        .unwrap_or("请结合上下文人工核对")
        .trim()
        .to_string();

    Ok(LlmReviewResult {
        verdict,
        confidence,
        summary,
        reason,
        model_used: model_used.to_string(),
    })
}

/// 将前端语言代码映射为给 LLM 指定的自然语言回复名称
fn reply_language_name(locale: Option<&str>) -> &'static str {
    match locale.unwrap_or("zh").trim().to_lowercase().as_str() {
        "en" | "en-us" | "en-gb" => "English",
        "ja" | "ja-jp" => "Japanese",
        "de" | "de-de" => "German",
        "es" | "es-es" => "Spanish",
        _ => "Simplified Chinese",
    }
}

/// 构造发送给 LLM 的英文系统提示词与用户提示词（要求模型按用户界面语言输出 summary 与 reason）
fn build_llm_prompts(
    file_path: &str,
    rule_id: &str,
    rule_name: &str,
    evidence: &str,
    snippet: &str,
    locale: Option<&str>,
) -> (String, String) {
    let reply_lang = reply_language_name(locale);
    let system_prompt = format!(
        "You are a senior endpoint security and AI prompt-injection security auditor. \
         Analyze the file path, triggered static rule, evidence, and redacted local context snippet to determine whether this alert is a genuine malicious threat or a false positive from legitimate software/SDK/documentation. \
         Return STRICTLY a single valid JSON object with no extra prose or markdown: \
         {{\"verdict\":\"malicious\"|\"suspicious\"|\"benign\",\"confidence\":0-100,\"summary\":\"one-sentence conclusion in {reply_lang}\",\"reason\":\"concise technical rationale in {reply_lang} (under 80 words)\"}}. \
         Important: Keep the JSON keys and the \"verdict\" enum value in English, and write ONLY \"summary\" and \"reason\" in {reply_lang}."
    );

    let user_prompt = format!(
        "File Path: {file_path}\nTriggered Rule: {rule_id} ({rule_name})\nStatic Evidence: {evidence}\n\nRedacted Local Context:\n```\n{snippet}\n```"
    );

    (system_prompt, user_prompt)
}

/// 使用用户自配的 LLM（OpenAI 兼容 / 本地 Ollama）对单条静态告警执行上下文语义复核
pub fn review_finding_with_llm(
    file_path: &str,
    rule_id: &str,
    rule_name: &str,
    evidence: &str,
    line_number: Option<usize>,
    locale: Option<&str>,
) -> RoomResult<LlmReviewResult> {
    let cfg = {
        let _guard = llm_lock().lock().unwrap_or_else(|e| e.into_inner());
        load_unlocked()
    };
    let status = to_status(&cfg);
    if !status.configured {
        return Err(RoomError::InvalidTarget(
            "尚未配置 AI 语义复核引擎，请先点击「云端引擎配置」填写 Endpoint 与 Model".into(),
        ));
    }

    let path = Path::new(file_path);
    let snippet = if path.is_file() {
        let bytes = fs::read(path).unwrap_or_default();
        if bytes.len() <= 2 * 1024 * 1024 {
            decode_text_bytes(&bytes)
                .map(|t| extract_and_redact_snippet(&t, line_number))
                .unwrap_or_else(|| "[Binary file; text context unavailable]".to_string())
        } else {
            "[File exceeds 2MB; review based on static evidence only]".to_string()
        }
    } else {
        "[File no longer exists on disk; review based on static evidence only]".to_string()
    };

    let (system_prompt, user_prompt) =
        build_llm_prompts(file_path, rule_id, rule_name, evidence, &snippet, locale);

    let body = serde_json::json!({
        "model": cfg.model,
        "temperature": 0.1,
        "messages": [
            { "role": "system", "content": system_prompt },
            { "role": "user", "content": user_prompt }
        ]
    });

    let url = build_chat_completions_url(&cfg.endpoint);
    let mut builder = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(30)))
        .user_agent("RoomClear-Security/0.3")
        .http_status_as_error(false);
    // NOTE: 远程 LLM 自动继承系统代理；本地 Ollama (localhost/127.0.0.1) 直连不走代理
    if !is_local_endpoint(&cfg.endpoint) {
        if let Some(proxy_url) = detect_system_http_proxy() {
            if let Ok(proxy) = ureq::Proxy::new(&proxy_url) {
                builder = builder.proxy(Some(proxy));
            }
        }
    }
    let agent = builder.build().new_agent();

    let mut req = agent.post(&url).header("Content-Type", "application/json");
    if !cfg.api_key.trim().is_empty() {
        req = req.header("Authorization", &format!("Bearer {}", cfg.api_key.trim()));
    }

    let mut resp = req
        .send(body.to_string())
        .map_err(|e| RoomError::VerificationFailed(format!("请求 AI 复核接口失败: {e}")))?;
    let code = resp.status().as_u16();
    let resp_text = resp
        .body_mut()
        .read_to_string()
        .map_err(|e| RoomError::VerificationFailed(format!("读取 AI 复核响应失败: {e}")))?;

    if code != 200 {
        return Err(RoomError::VerificationFailed(format!(
            "AI 复核接口返回 HTTP {code}"
        )));
    }

    let json: Value = serde_json::from_str(&resp_text)
        .map_err(|_| RoomError::VerificationFailed("AI 复核接口返回非 JSON 数据".into()))?;
    let content = json
        .pointer("/choices/0/message/content")
        .and_then(|v| v.as_str())
        .ok_or_else(|| RoomError::VerificationFailed("AI 复核响应缺少 choices[0].message.content".into()))?;

    parse_llm_verdict_json(content, &cfg.model)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_secrets_and_parses_markdown_wrapped_json() {
        let sample = "line1\nAPI_KEY=sk-1234567890abcdef1234567890\nGITHUB=ghp_1234567890abcdefghijklmno\nline4";
        let snippet = extract_and_redact_snippet(sample, Some(2));
        assert!(!snippet.contains("sk-1234567890"));
        assert!(!snippet.contains("ghp_1234567890"));
        assert!(snippet.contains("[REDACTED_SECRET]"));

        let wrapped = "```json\n{\"verdict\":\"benign\",\"confidence\":94,\"summary\":\"属于正常 SDK 字符表\",\"reason\":\"内容为 Unicode 宽度映射表，无恶意执行行为\"}\n```";
        let res = parse_llm_verdict_json(wrapped, "qwen2.5:7b").expect("应正确解析代码块包裹的 JSON");
        assert_eq!(res.verdict, "benign");
        assert_eq!(res.confidence, 94);
        assert_eq!(res.model_used, "qwen2.5:7b");
    }

    #[test]
    fn chat_completions_url_normalization() {
        assert_eq!(
            build_chat_completions_url("http://localhost:11434/v1"),
            "http://localhost:11434/v1/chat/completions"
        );
        assert_eq!(
            build_chat_completions_url("https://api.openai.com"),
            "https://api.openai.com/v1/chat/completions"
        );
        assert_eq!(
            build_chat_completions_url("https://api.deepseek.com/v1/chat/completions"),
            "https://api.deepseek.com/v1/chat/completions"
        );
    }

    #[test]
    fn builds_english_prompts_with_target_reply_language() {
        let (sys_ja, user_ja) = build_llm_prompts(
            "C:\\demo\\a.py",
            "AI-SHELL-001",
            "Remote script",
            "curl ...",
            "print(1)",
            Some("ja"),
        );
        assert!(sys_ja.contains("in Japanese"));
        assert!(sys_ja.is_ascii());
        assert!(user_ja.starts_with("File Path:"));

        let (sys_en, _) = build_llm_prompts("a.py", "R1", "N1", "E1", "S1", Some("en"));
        assert!(sys_en.contains("in English"));
        assert_eq!(reply_language_name(Some("de")), "German");
        assert_eq!(reply_language_name(Some("es")), "Spanish");
        assert_eq!(reply_language_name(Some("zh")), "Simplified Chinese");
    }
}
