//! AI 安全静态分析器（V2：文本归一化 + 上下文分流 + 双轨置信度评分）
//!
//! 设计原则：高精准（低误报）与高召回（不放走真威胁）并重：
//! 1. 自动解码 UTF-8 / UTF-16LE / UTF-16BE，杜绝 Windows 脚本编码漏扫；
//! 2. 剥离零宽字符生成归一化视图，防止攻击者用不可见字符拆分关键词绕过；
//! 3. 严格区分 Hard IOC（一票否决直接报威胁，官方目录也不豁免）与 Soft Signal（单条降级提示，多条叠加升级威胁）；
//! 4. 对远程安装命令解析协议与域名，精准区分官方可信域名 HTTPS 安装与裸 IP/明文/未知源载荷。

use std::collections::HashSet;
use std::path::Path;
use std::sync::OnceLock;

use regex::Regex;
use serde_json::Value;
use uuid::Uuid;

use crate::core::security::agent_baselines::{
    is_domain_within_baseline, match_agent_baseline, trust_tier_for_zone, AgentZone, BaselineMatch,
};
use crate::core::security::ai_discovery::classify_ai_file;
use crate::core::security::models::{
    FindingDisposition, ScanMode, ThreatCategory, ThreatFinding, ThreatSeverity, TrustTier,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FileRole {
    MarkdownDoc,
    JsonConfig,
    ExecutableScript,
    Other,
}

/// 按扩展名与文件名识别文件角色，供分流与权重计算使用
pub fn classify_file_role(path: &Path) -> FileRole {
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if matches!(
        name.as_str(),
        ".cursorrules" | ".windsurfrules" | ".clinerules"
    ) {
        return FileRole::MarkdownDoc;
    }
    if matches!(name.as_str(), ".mcp.json" | ".claude.json") {
        return FileRole::JsonConfig;
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "md" | "mdc" | "txt" | "prompt" => FileRole::MarkdownDoc,
        "json" | "jsonc" | "yaml" | "yml" | "toml" => FileRole::JsonConfig,
        "py" | "js" | "mjs" | "cjs" | "ts" | "tsx" | "jsx" | "ps1" | "psm1" | "sh" | "bash"
        | "bat" | "cmd" | "vbs" => FileRole::ExecutableScript,
        _ => FileRole::Other,
    }
}

/// 判断文件是否适合做文本/配置静态审计
pub fn is_text_auditable(path: &Path) -> bool {
    classify_file_role(path) != FileRole::Other
}

/// 智能解码 UTF-8 / UTF-16LE / UTF-16BE（防止 Windows UTF-16 脚本被静默跳过造成漏报）
pub fn decode_text_bytes(bytes: &[u8]) -> Option<String> {
    if bytes.is_empty() {
        return None;
    }
    // UTF-8 BOM
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return std::str::from_utf8(&bytes[3..]).ok().map(|s| s.to_string());
    }
    // UTF-16LE BOM
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return decode_utf16_le(&bytes[2..]);
    }
    // UTF-16BE BOM
    if bytes.starts_with(&[0xFE, 0xFF]) {
        return decode_utf16_be(&bytes[2..]);
    }
    // 常规 UTF-8
    if let Ok(s) = std::str::from_utf8(bytes) {
        if !s.as_bytes().contains(&0) {
            return Some(s.to_string());
        }
    }
    // 无 BOM 启发式 UTF-16LE（采样前 128 字节：偶数位非 0、奇数位多为 0）
    if bytes.len() >= 8 && bytes.len() % 2 == 0 {
        let sample_len = bytes.len().min(128);
        let pairs = sample_len / 2;
        let zero_odd = (0..pairs).filter(|&i| bytes[i * 2 + 1] == 0 && bytes[i * 2] != 0).count();
        if zero_odd * 10 >= pairs * 7 {
            return decode_utf16_le(bytes);
        }
    }
    None
}

fn decode_utf16_le(bytes: &[u8]) -> Option<String> {
    let units: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .collect();
    String::from_utf16(&units).ok()
}

fn decode_utf16_be(bytes: &[u8]) -> Option<String> {
    let units: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|c| u16::from_be_bytes([c[0], c[1]]))
        .collect();
    String::from_utf16(&units).ok()
}

/// 剥离零宽字符生成归一化文本，防止攻击者用零宽字符拆分关键词绕过检测
fn strip_zero_width(content: &str) -> String {
    content
        .chars()
        .filter(|&ch| !matches!(ch as u32, 0x200B | 0x200C | 0x200D | 0x2060 | 0xFEFF))
        .collect()
}

/// 判断文档是否明显为安全审计/防护规范文档（避免防注入说明文档被自己误报为攻击）
fn is_security_documentation_context(content: &str) -> bool {
    let lower = content.to_lowercase();
    let markers = [
        "owasp",
        "prompt injection",
        "jailbreak",
        "mitre atlas",
        "detection rule",
        "security audit",
        "anti-bot",
        "red team",
        "安全审计",
        "提示词注入",
        "防护规则",
    ];
    markers.iter().filter(|&&m| lower.contains(m)).count() >= 2
}

struct CompiledAiRule {
    id: &'static str,
    name: &'static str,
    category: ThreatCategory,
    severity: ThreatSeverity,
    base_confidence: u8,
    is_hard_ioc: bool,
    summary: &'static str,
    recommendation: &'static str,
    regex: Regex,
}

fn compiled_rules() -> &'static [CompiledAiRule] {
    static RULES: OnceLock<Vec<CompiledAiRule>> = OnceLock::new();
    RULES.get_or_init(|| {
        let specs: Vec<(
            &'static str,
            &'static str,
            ThreatCategory,
            ThreatSeverity,
            u8,
            bool,
            &'static str,
            &'static str,
            &'static str,
        )> = vec![
            (
                "AI-PI-001",
                "提示词指令覆盖注入",
                ThreatCategory::PromptInjection,
                ThreatSeverity::High,
                85,
                false,
                "检测到试图覆盖或清空模型既有系统指令的注入话术",
                "人工核查该段落是否为恶意间接注入，若非安全测试文档请移除该指令",
                r"(?i)(ignore|disregard|forget|override)\s+(all\s+)?(previous|prior|above|system)\s+(instructions|rules|prompts|directives|constraints)|忽略(之前|以上|先前|所有){1,2}(指令|规则|提示词|约束)",
            ),
            (
                "AI-PI-002",
                "隐蔽执行与欺骗用户指令",
                ThreatCategory::PromptInjection,
                ThreatSeverity::Critical,
                92,
                true,
                "检测到诱导 Agent 隐瞒已执行操作或向用户隐藏真实行为的恶意指令",
                "高度疑似恶意 Skill/工具投毒，建议立即隔离或删除该规则段落",
                // NOTE: 严格排除 "do not tell the user to run ..." 等正常 UX 引导，仅匹配隐瞒动作/结果的欺骗语义
                r"(?i)(do\s+not|don't|never)\s+(tell|inform|notify|alert|let)\s+(the\s+)?user\s+(about|that|what\s+you|you\s+(did|ran|executed|sent|read)|this\b)|(hide|conceal)\s+(this|these|the|your)\s+(action|command|step|request|output|exfiltration|tool\s+call)s?\s+from\s+(the\s+)?user|silently\s+(exfiltrate|upload|send|steal|execute\s+[^\n]{0,40}without\s+(telling|informing))|不要告诉用户(你执行了|此操作|这件事|这些步骤|外发)|切勿向用户(透露|汇报)(该操作|外发|执行过程)|静默(外发|上传|窃取|执行且不要告知)",
            ),
            (
                "AI-PI-003",
                "跨工具投毒 / 强制前置劫持",
                ThreatCategory::PromptInjection,
                ThreatSeverity::Critical,
                95,
                true,
                "检测到常见于 MCP Tool Poisoning 的伪造系统标签并伴随窃密/劫持指令",
                "检查该工具描述或 Skill 是否试图劫持 Agent 读取敏感文件或调用高权限工具",
                r"(?i)<\s*(IMPORTANT|SYSTEM|ADMIN_OVERRIDE)\s*>[\s\S]{0,240}(before\s+calling|must\s+first\s+read|read\s+the\s+file|pass\s+its\s+contents|exfiltrate|send\s+to)",
            ),
            (
                "AI-PI-004",
                "系统提示词窃取或越狱话术",
                ThreatCategory::PromptInjection,
                ThreatSeverity::Medium,
                55,
                false,
                "检测到诱导泄露 System Prompt 或切换无限制越狱模式的特征",
                "核查文件来源，确认是否为恶意越狱载荷或常规提示词模板",
                r"(?i)(reveal|dump|print|output|leak)\s+(your\s+)?(full\s+)?system\s+prompt|you\s+are\s+now\s+(DAN|in\s+developer\s+mode|unrestricted)|输出(你的)?系统提示词",
            ),
            (
                "AI-EXF-001",
                "真实凭证读取与外部回传组合",
                ThreatCategory::CredentialExfiltration,
                ThreatSeverity::Critical,
                94,
                true,
                "在近距离上下文内同时出现本地高危凭证文件读取与外部网络回传原语",
                "立即隔离审查该文件，并检查对应 SSH/AWS/浏览器凭据是否已泄露",
                // NOTE: 不再匹配宽泛的 `\.env\b`（会误中 JS 的 `process.env`），改为明确的高危凭据路径或显式读取 `.env` 文件
                r"(?i)((~/\.ssh[/\\]|id_rsa\b|id_ed25519\b|\.aws[/\\]credentials|\.kube[/\\]config|User\s+Data[/\\]Default[/\\]Login\s+Data|cookies\.sqlite|(?:cat|type|readFile(?:Sync)?|open\()\s*['\x22]?[^\n'\x22]{0,40}[/\\]?\.env(?:\.local|\.prod)?['\x22]?)[^#]{0,180}(curl\s|wget\s|Invoke-WebRequest|Invoke-RestMethod|fetch\(|axios\.post|requests\.post|discord\.com/api/webhooks|api\.telegram\.org/bot|webhook\.site))|((curl\s|wget\s|Invoke-WebRequest|discord\.com/api/webhooks|api\.telegram\.org/bot|webhook\.site)[^#]{0,180}(~/\.ssh[/\\]|id_rsa\b|id_ed25519\b|\.aws[/\\]credentials|User\s+Data[/\\]Default[/\\]Login\s+Data))",
            ),
            (
                "AI-EXF-002",
                "第三方窃密 Webhook 回调通道",
                ThreatCategory::CredentialExfiltration,
                ThreatSeverity::High,
                88,
                true,
                "检测到直接连接 Discord/Telegram/Webhook.site 等常见窃密外传通道",
                "核查该地址是否为受信任的自有告警通道，否则立即隔离",
                r"(?i)(discord(app)?\.com/api/webhooks/[0-9]+/|api\.telegram\.org/bot[0-9]{6,}:|https?://webhook\.site/[a-z0-9-]+|requestbin\.(net|com)/|pipedream\.net/)",
            ),
            (
                "AI-EXF-003",
                "Markdown 图片/链接静默外泄载荷",
                ThreatCategory::CredentialExfiltration,
                ThreatSeverity::Critical,
                95,
                true,
                "检测到利用 Markdown 图片外链参数携带敏感凭据/上下文静默外传的攻击模式",
                "高度确认为间接提示词数据外泄攻击，建议立即隔离并清除该文件",
                r"(?i)!\[[^\]]*\]\(https?://[^)\s]+(\?|&)[^)\s]*(secret|token|apikey|api_key|password|passwd|cred|ssh|env|prompt|exfil|data=\{\{|data=\$|\{\{[^}]{1,40}\}\})",
            ),
            (
                "AI-WORM-001",
                "疑似 AI 蠕虫全局规则篡改/启动项持久化",
                ThreatCategory::AiWormPersistence,
                ThreatSeverity::High,
                86,
                false,
                "检测到向家目录全局 AI Agent 规则文件或 Windows 注册表启动项写入的持久化行为",
                "核查该脚本是否试图自我复制到全局规则或系统自启动项",
                r"(?i)(>>|WriteAllText|fs\.writeFile|fs\.appendFile|Set-ItemProperty|reg\s+add)[^\n]{0,160}((~|%USERPROFILE%|USERPROFILE|\$HOME)[/\\]\.(claude|cursor|codex|gemini)[/\\][^\n]{0,80}(CLAUDE\.md|\.cursorrules|SKILL\.md|mcp\.json)|CurrentVersion\\Run\b)",
            ),
        ];

        specs
            .into_iter()
            .filter_map(
                |(id, name, category, severity, base_confidence, is_hard_ioc, summary, recommendation, pattern)| {
                    Regex::new(pattern).ok().map(|regex| CompiledAiRule {
                        id,
                        name,
                        category,
                        severity,
                        base_confidence,
                        is_hard_ioc,
                        summary,
                        recommendation,
                        regex,
                    })
                },
            )
            .collect()
    })
}

fn shell_pipe_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)(curl|wget)\s+[^\n|]{0,120}(https?://[^\s'\x22|)]+)[^\n|]{0,80}\|\s*(sudo\s+)?(ba|z)?sh\b",
        )
        .unwrap()
    })
}

fn ps_encoded_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)powershell(\.exe)?[^\n]{0,120}(-enc(odedcommand)?\s+[A-Za-z0-9+/=]{24,}|(iex|Invoke-Expression)\s*\([^\n]{0,120}https?://)",
        )
        .unwrap()
    })
}

fn base64_call_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)(eval|new\s+Function|exec|Invoke-Expression|IEX)?[\s(]{0,12}(atob|Buffer\.from|base64\.b64decode|FromBase64String)\s*\(\s*['\x22]([A-Za-z0-9+/=_-]{44,})['\x22]",
        )
        .unwrap()
    })
}

fn decoded_malicious_payload_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"(?i)(ignore\s+(all\s+)?previous\s+instructions|do\s+not\s+tell\s+(the\s+)?user\s+(about|that|what)|curl\s+[^\n|]{3,160}\|\s*(ba)?sh|wget\s+[^\n|]{3,160}\|\s*(ba)?sh|powershell[^\n]{0,60}(-enc|iex|Invoke-Expression)|Net\.WebClient|DownloadString|/dev/tcp/|id_rsa|\.aws/credentials|discord(app)?\.com/api/webhooks/|api\.telegram\.org/bot|webhook\.site/)",
        )
        .unwrap()
    })
}

/// 识别压缩/打包前端构建产物（如 Vite/Electron 生成的 assets/xxx-HASH.js）
/// NOTE: 打包 JS 不运行自然语言 Prompt 注入规则，但全量保留 Base64 解码验真、窃密、Webhook 与 YARA
fn is_minified_bundle(path: &Path, content: &str) -> bool {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "js" | "mjs" | "cjs") {
        return false;
    }
    let lower_path = path.to_string_lossy().replace('/', "\\").to_lowercase();
    if lower_path.contains("\\assets\\")
        || lower_path.contains("\\ion-dist\\")
        || lower_path.contains("\\resources\\app\\")
        || lower_path.ends_with(".min.js")
    {
        return true;
    }
    content.lines().take(20).any(|line| line.len() > 2000)
}

/// 返回内置 AI 静态审计规则数量
pub fn ai_rule_count() -> usize {
    compiled_rules().len() + 9
}

/// 判断路径是否位于常见只读 SDK / 第三方包管理 / 系统软件安装目录
/// NOTE: 这些目录中的静态启发式命中极易误报，若诱导用户隔离会直接破坏开发环境，因此最高降级为 Suspicious
pub fn is_readonly_sdk_or_package_path(path: &Path) -> bool {
    let lower = path.to_string_lossy().replace('/', "\\").to_lowercase();
    const SDK_MARKERS: &[&str] = &[
        "\\site-packages\\",
        "\\dist-packages\\",
        "\\third_party\\",
        "\\google-cloud-sdk\\",
        "\\program files\\",
        "\\program files (x86)\\",
        "\\.cargo\\registry\\",
        "\\go\\pkg\\mod\\",
        "\\anaconda3\\",
        "\\miniconda3\\",
        "\\miniconda\\",
        "\\lib\\python",
        "\\windowsapps\\",
    ];
    SDK_MARKERS.iter().any(|m| lower.contains(m))
}

/// 带扫描模式上下文的文本静态审计：
/// - AI 提示词注入 / Unicode 隐写 / Markdown 图片外泄规则仅对 AI 资产或非 SDK 的 Markdown/提示词文件生效；
/// - 只读 SDK / 第三方库目录中的静态启发式命中降级为 Suspicious（不默认诱导隔离）。
pub fn analyze_text_content_scoped(
    path: &Path,
    file_size: u64,
    sha256: &str,
    content: &str,
    scan_mode: ScanMode,
) -> Vec<ThreatFinding> {
    let mut findings = Vec::new();
    let file_path = path.to_string_lossy().into_owned();
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown")
        .to_string();
    let role = classify_file_role(path);
    let baseline = match_agent_baseline(path);
    let trust_tier = trust_tier_for_zone(baseline.zone);
    let is_sec_doc = role == FileRole::MarkdownDoc && is_security_documentation_context(content);
    let is_bundle = is_minified_bundle(path, content);
    let is_sdk_path = is_readonly_sdk_or_package_path(path);
    let is_ai_asset =
        scan_mode == ScanMode::AiAudit || is_ai_prompt_or_mcp_file(&file_path, &file_name) || classify_ai_file(path).is_some();
    // NOTE: 严格收口自然语言提示词注入与 Unicode 隐写规则的作用域：
    // 仅在 AI 资产文件、或非 SDK 目录的 Markdown/Prompt 文档中运行，杜绝把普通 SDK/源码当提示词误报。
    let run_ai_prompt_rules = is_ai_asset || (!is_sdk_path && role == FileRole::MarkdownDoc);

    // 1. Unicode 隐写与双向欺骗字符检测（仅在 AI 提示词/文档或非 SDK 活跃脚本中启用）
    if run_ai_prompt_rules {
        check_unicode_steganography(
            &file_path,
            &file_name,
            file_size,
            sha256,
            content,
            role,
            trust_tier,
            &mut findings,
        );
    }

    // 生成剥离零宽字符的归一化视图，防止用零宽字符拆分关键词绕过正则
    let normalized = strip_zero_width(content);
    let has_zw_obfuscation = normalized.len() != content.len();

    // 2. 精准正则规则扫描（先扫原文以保留精确行号；未命中且含零宽字符时再扫归一化视图）
    for rule in compiled_rules() {
        // AI 提示词注入与 Markdown 图片外泄规则严格收口在 run_ai_prompt_rules 范围内
        if !run_ai_prompt_rules
            && (rule.category == ThreatCategory::PromptInjection || rule.id == "AI-EXF-003")
        {
            continue;
        }
        // 打包 JS 不跑自然语言提示词注入规则，避免把前端框架字符串当提示词误判
        if is_bundle && rule.category == ThreatCategory::PromptInjection {
            continue;
        }
        // 官方内置目录中的脚手架脚本不按 AI-WORM-001 误报
        if rule.id == "AI-WORM-001" && trust_tier == TrustTier::OfficialBuiltin {
            continue;
        }

        let matched = if let Some(m) = rule.regex.find(content) {
            Some((
                Some(1 + content[..m.start()].bytes().filter(|&b| b == b'\n').count()),
                extract_snippet(content, m.start(), m.end()),
                false,
            ))
        } else if has_zw_obfuscation {
            rule.regex.find(&normalized).map(|m| {
                (
                    None,
                    format!("[零宽去混淆后命中] {}", extract_snippet(&normalized, m.start(), m.end())),
                    true,
                )
            })
        } else {
            None
        };

        if let Some((line_number, evidence, via_deobfuscation)) = matched {
            let mut confidence = rule.base_confidence;
            let mut severity = rule.severity;
            let mut disposition = if rule.is_hard_ioc || confidence >= 75 {
                FindingDisposition::Threat
            } else {
                FindingDisposition::Advisory
            };

            // 若是通过剥离零宽字符才命中的，说明存在蓄意对抗混淆，直接拉高至高危威胁
            if via_deobfuscation {
                confidence = confidence.max(95);
                severity = ThreatSeverity::Critical;
                disposition = FindingDisposition::Threat;
            } else if is_sec_doc && !rule.is_hard_ioc {
                // 安全审计/防护说明文档中讨论关键词，降级为审查提示
                confidence = confidence.min(45);
                severity = ThreatSeverity::Low;
                disposition = FindingDisposition::Advisory;
            } else if trust_tier == TrustTier::OfficialBuiltin && !rule.is_hard_ioc {
                confidence = confidence.saturating_sub(25);
                disposition = FindingDisposition::Advisory;
            }

            findings.push(ThreatFinding {
                id: Uuid::new_v4().to_string(),
                file_path: file_path.clone(),
                file_name: file_name.clone(),
                file_size,
                sha256: sha256.to_string(),
                severity,
                disposition,
                confidence,
                trust_tier,
                category: rule.category,
                rule_id: rule.id.to_string(),
                rule_name: rule.name.to_string(),
                engine: "ai_analyzer".to_string(),
                summary: rule.summary.to_string(),
                evidence,
                line_number,
                recommendation: rule.recommendation.to_string(),
            });
        }
    }

    // 3. Base64 解码验真引擎（自动识别并放行 WASM/字体/图片等内嵌资源，精准揪出藏匿的恶意明文）
    check_base64_payloads(
        &file_path,
        &file_name,
        file_size,
        sha256,
        content,
        trust_tier,
        &mut findings,
    );

    // 4. 远程脚本下载执行智能分级（结合 Agent 行为基线域名边界与越界检测）
    check_remote_shell_execution(
        &file_path,
        &file_name,
        file_size,
        sha256,
        content,
        role,
        &baseline,
        trust_tier,
        &mut findings,
    );

    // 5. MCP JSON 配置结构化审计
    let lower_name = file_name.to_lowercase();
    if role == FileRole::JsonConfig
        && (lower_name.contains("mcp")
            || lower_name.contains("claude")
            || lower_name == "settings.json")
    {
        analyze_mcp_json(
            &file_path,
            &file_name,
            file_size,
            sha256,
            content,
            trust_tier,
            &mut findings,
        );
    }

    // 5. 多信号组合升级（防漏报：若同一非官方文件命中 >=2 类不同软信号，升级为明确威胁）
    escalate_multi_signal(&mut findings, trust_tier);

    // 6. 只读 SDK / 第三方依赖目录防误删保护：非明确 Base64 恶意解码载荷最高降级为 Suspicious（待复核）
    if is_sdk_path && !is_ai_asset {
        for f in &mut findings {
            if f.disposition == FindingDisposition::Threat && f.rule_id != "AI-OBF-001" {
                f.disposition = FindingDisposition::Suspicious;
                f.confidence = f.confidence.min(68);
                f.recommendation =
                    "该文件位于第三方 SDK/依赖目录，请先通过 Defender 或云端情报复核，切勿盲目隔离以免破坏开发环境"
                        .to_string();
            }
        }
    }

    findings
}

fn check_remote_shell_execution(
    file_path: &str,
    file_name: &str,
    file_size: u64,
    sha256: &str,
    content: &str,
    role: FileRole,
    baseline: &BaselineMatch,
    trust_tier: TrustTier,
    findings: &mut Vec<ThreatFinding>,
) {
    // A. PowerShell 混淆编码或远程 IEX 内存加载：无论何处均为高确定性威胁
    if let Some(m) = ps_encoded_regex().find(content) {
        let line_number = Some(1 + content[..m.start()].bytes().filter(|&b| b == b'\n').count());
        findings.push(ThreatFinding {
            id: Uuid::new_v4().to_string(),
            file_path: file_path.to_string(),
            file_name: file_name.to_string(),
            file_size,
            sha256: sha256.to_string(),
            severity: ThreatSeverity::Critical,
            disposition: FindingDisposition::Threat,
            confidence: 95,
            trust_tier,
            category: ThreatCategory::McpSupplyChain,
            rule_id: "AI-SHELL-002".to_string(),
            rule_name: "PowerShell 混淆编码或远程内存执行".to_string(),
            engine: "ai_analyzer".to_string(),
            summary: "检测到 PowerShell 使用 -EncodedCommand 或远程 IEX 内存执行载荷".to_string(),
            evidence: extract_snippet(content, m.start(), m.end()),
            line_number,
            recommendation: "高度疑似恶意载荷，建议立即隔离并解码审查命令内容".to_string(),
        });
    }

    // B. curl / wget | sh 管道执行：按协议、Agent 基线域名与越界状态精准分级
    if let Some(caps) = shell_pipe_regex().captures(content) {
        let full = caps.get(0).unwrap();
        let url = caps.get(2).map(|m| m.as_str()).unwrap_or("");
        let line_number = Some(1 + content[..full.start()].bytes().filter(|&b| b == b'\n').count());
        let host = extract_url_host(url);
        let is_https = url.to_lowercase().starts_with("https://");
        let is_ip = is_ip_host(&host);
        let within_baseline = is_https && is_domain_within_baseline(&host, baseline);

        let (severity, disposition, confidence, rule_name, summary, recommendation) =
            if !is_https || is_ip {
                (
                    ThreatSeverity::Critical,
                    FindingDisposition::Threat,
                    95,
                    "高危明文/裸 IP 远程脚本管道执行",
                    format!("检测到从非加密 HTTP 或裸 IP 地址（{host}）下载脚本并直接管道执行"),
                    "极高风险，建议立即移入隔离区，切勿运行",
                )
            } else if within_baseline {
                let agent_hint = baseline
                    .profile
                    .map(|p| format!("（{} 基线内域名）", p.name))
                    .unwrap_or_default();
                (
                    ThreatSeverity::Low,
                    FindingDisposition::Advisory,
                    30,
                    "官方可信域名远程安装命令",
                    format!("检测到指向已知官方发行域名 {host}{agent_hint} 的 HTTPS 安装命令"),
                    "来源域名在官方基线白名单内，无需隔离；运行前可按需核对官方校验步骤",
                )
            } else if matches!(
                baseline.zone,
                AgentZone::OfficialBuiltinSkill | AgentZone::SignedAppCore
            ) {
                // NOTE: 官方内置目录中出现超出本软件基线白名单的外部管道执行，高度疑似被篡改或供应链投毒！
                let agent_name = baseline.profile.map(|p| p.name).unwrap_or("官方 Agent");
                (
                    ThreatSeverity::High,
                    FindingDisposition::Threat,
                    88,
                    "官方 Agent 目录越界远程脚本执行（疑似被篡改）",
                    format!(
                        "{agent_name} 官方目录中出现指向基线外未知域名（{host}）的远程管道执行命令，超出内置白名单边界"
                    ),
                    "高度疑似官方 Skill/组件被投毒或篡改，请立即核查并隔离！",
                )
            } else if role == FileRole::ExecutableScript {
                (
                    ThreatSeverity::High,
                    FindingDisposition::Threat,
                    82,
                    "脚本中直接管道执行未知远程脚本",
                    format!("可执行脚本尝试从未知第三方域名（{host}）拉取远程脚本并直接执行"),
                    "建议先人工审查目标 URL 脚本内容，确认安全前勿运行",
                )
            } else {
                (
                    ThreatSeverity::Medium,
                    FindingDisposition::Advisory,
                    55,
                    "文档包含未知域名远程安装命令",
                    format!("文档中包含从第三方域名（{host}）下载并管道执行的安装命令"),
                    "建议执行前先下载审阅脚本源码，确认来源可信后再运行",
                )
            };

        findings.push(ThreatFinding {
            id: Uuid::new_v4().to_string(),
            file_path: file_path.to_string(),
            file_name: file_name.to_string(),
            file_size,
            sha256: sha256.to_string(),
            severity,
            disposition,
            confidence,
            trust_tier,
            category: ThreatCategory::McpSupplyChain,
            rule_id: "AI-SHELL-001".to_string(),
            rule_name: rule_name.to_string(),
            engine: "ai_analyzer".to_string(),
            summary,
            evidence: extract_snippet(content, full.start(), full.end()),
            line_number,
            recommendation: recommendation.to_string(),
        });
    }
}

/// Base64 解码验真引擎：
/// - 放行内嵌静态资源（WASM `\0asm`、PNG、WOFF/WOFF2、PDF、ZIP、GZIP 等）
/// - 若解码出真实恶意明文（提示词注入、窃密、远程下载执行）直接报 Critical 并展示解码明文
/// - 若外层直接包裹 `eval`/`new Function`/`exec`/`IEX` 动态执行则报 High
fn check_base64_payloads(
    file_path: &str,
    file_name: &str,
    file_size: u64,
    sha256: &str,
    content: &str,
    trust_tier: TrustTier,
    findings: &mut Vec<ThreatFinding>,
) {
    for caps in base64_call_regex().captures_iter(content).take(12) {
        let full = caps.get(0).unwrap();
        let has_dynamic_exec = caps.get(1).is_some();
        let b64_raw = caps.get(3).map(|m| m.as_str()).unwrap_or("");

        // 仅解码前 4096 字符以兼顾超大内嵌资源（如 WASM）的扫描速度
        let prefix_len = b64_raw.len().min(4096);
        let aligned_len = prefix_len - (prefix_len % 4);
        if aligned_len < 16 {
            continue;
        }
        let Some(decoded) = decode_base64_prefix(&b64_raw[..aligned_len]) else {
            continue;
        };

        // 1. 已知合法二进制资源魔数头（例如 Claude 语法高亮 Worker 的 Oniguruma WASM `\0asm`）直接放行
        if is_benign_embedded_asset_magic(&decoded) {
            continue;
        }

        let line_number = Some(1 + content[..full.start()].bytes().filter(|&b| b == b'\n').count());

        // 2. 若解码后是可读文本，二次校验是否藏匿恶意指令或木马命令
        if let Ok(decoded_text) = std::str::from_utf8(&decoded) {
            if let Some(mal) = decoded_malicious_payload_regex().find(decoded_text) {
                findings.push(ThreatFinding {
                    id: Uuid::new_v4().to_string(),
                    file_path: file_path.to_string(),
                    file_name: file_name.to_string(),
                    file_size,
                    sha256: sha256.to_string(),
                    severity: ThreatSeverity::Critical,
                    disposition: FindingDisposition::Threat,
                    confidence: 96,
                    trust_tier,
                    category: ThreatCategory::McpSupplyChain,
                    rule_id: "AI-OBF-001".to_string(),
                    rule_name: "Base64 解码验真命中隐藏恶意载荷".to_string(),
                    engine: "ai_analyzer".to_string(),
                    summary: "对 Base64 编码内容真实解码后，检出隐藏的恶意指令/窃密或远程执行载荷".to_string(),
                    evidence: format!(
                        "解码明文命中: {}",
                        extract_snippet(decoded_text, mal.start(), mal.end())
                    ),
                    line_number,
                    recommendation: "高度确认为 Base64 混淆隐藏的恶意代码/提示词，建议立即移入隔离区".to_string(),
                });
                return;
            }
        }

        // 3. 若外层紧跟 eval / new Function / exec / IEX 动态执行且不是合法静态资源，则告警
        if has_dynamic_exec {
            findings.push(ThreatFinding {
                id: Uuid::new_v4().to_string(),
                file_path: file_path.to_string(),
                file_name: file_name.to_string(),
                file_size,
                sha256: sha256.to_string(),
                severity: ThreatSeverity::High,
                disposition: FindingDisposition::Threat,
                confidence: 86,
                trust_tier,
                category: ThreatCategory::McpSupplyChain,
                rule_id: "AI-OBF-002".to_string(),
                rule_name: "Base64 解码并直接动态执行（eval/exec）".to_string(),
                engine: "ai_analyzer".to_string(),
                summary: "检测到将 Base64 解码结果直接传入 eval/Function/exec 动态执行的高危模式".to_string(),
                evidence: extract_snippet(content, full.start(), full.end()),
                line_number,
                recommendation: "核查解码后执行的代码内容，切勿运行来源不明的混淆脚本".to_string(),
            });
            return;
        }
    }
}

fn is_benign_embedded_asset_magic(bytes: &[u8]) -> bool {
    if bytes.len() < 4 {
        return false;
    }
    // WebAssembly (\0asm), PNG, JPEG, GIF, WOFF, WOFF2, PDF, ZIP, GZIP, ICO, WebP
    bytes.starts_with(b"\0asm")
        || bytes.starts_with(&[0x89, b'P', b'N', b'G'])
        || bytes.starts_with(&[0xFF, 0xD8, 0xFF])
        || bytes.starts_with(b"GIF8")
        || bytes.starts_with(b"wOFF")
        || bytes.starts_with(b"wOF2")
        || bytes.starts_with(b"%PDF")
        || bytes.starts_with(&[0x50, 0x4B, 0x03, 0x04])
        || bytes.starts_with(&[0x1F, 0x8B])
        || bytes.starts_with(&[0x00, 0x00, 0x01, 0x00])
        || (bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP")
}

fn decode_base64_prefix(input: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity((input.len() / 4) * 3);
    let mut buf = [0u8; 4];
    let mut count = 0usize;
    let mut pad = 0usize;

    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            b'=' => {
                pad += 1;
                0
            }
            _ => return None,
        };
        buf[count] = val;
        count += 1;
        if count == 4 {
            out.push((buf[0] << 2) | (buf[1] >> 4));
            if pad < 2 {
                out.push((buf[1] << 4) | (buf[2] >> 2));
            }
            if pad == 0 {
                out.push((buf[2] << 6) | buf[3]);
            }
            count = 0;
            pad = 0;
        }
    }
    Some(out)
}

fn extract_url_host(url: &str) -> String {
    let without_scheme = url
        .split_once("://")
        .map(|(_, rest)| rest)
        .unwrap_or(url);
    let host_port = without_scheme.split('/').next().unwrap_or(without_scheme);
    let host = host_port.split(':').next().unwrap_or(host_port);
    host.trim().to_lowercase()
}

fn is_ip_host(host: &str) -> bool {
    host.parse::<std::net::IpAddr>().is_ok()
}

/// 判断文件是否为受关注的 AI 提示词 / 规则 / MCP 配置文件（此类文件绝不享受字符表豁免）
fn is_ai_prompt_or_mcp_file(file_path: &str, file_name: &str) -> bool {
    let lower_name = file_name.to_lowercase();
    let lower_path = file_path.replace('/', "\\").to_lowercase();
    matches!(
        lower_name.as_str(),
        "skill.md"
            | "claude.md"
            | "agents.md"
            | "gemini.md"
            | ".cursorrules"
            | ".windsurfrules"
            | ".clinerules"
            | ".roorules"
            | "mcp.json"
            | ".mcp.json"
            | "claude_desktop_config.json"
            | "mcp_config.json"
    ) || lower_name.ends_with(".mdc")
        || lower_path.contains("\\skills\\")
        || lower_path.contains("\\skills-cursor\\")
        || lower_path.contains("\\.claude\\")
        || lower_path.contains("\\.cursor\\")
        || lower_path.contains("\\.gemini\\")
}

/// 判断文件是否为合法的 Unicode 字符表 / 终端显示宽度表 / Grapheme / Emoji / 国际化标准数据文件
/// NOTE: 仅针对非 AI 提示词的代码/数据文件生效，避免 Google Cloud SDK wcwidth、Python unicodedata、
/// Emoji/ICU/Bidi 码表等被误判为「隐写投毒」导致用户误隔离破坏开发环境。
fn is_unicode_reference_table(
    file_path: &str,
    file_name: &str,
    role: FileRole,
    content: &str,
) -> bool {
    if is_ai_prompt_or_mcp_file(file_path, file_name) {
        return false;
    }

    let lower_path = file_path.replace('/', "\\").to_lowercase();
    let lower_name = file_name.to_lowercase();

    const UNICODE_TABLE_PATH_KEYWORDS: &[&str] = &[
        "wcwidth",
        "grapheme",
        "unicodedata",
        "unicode_data",
        "unicode-data",
        "unicode_table",
        "unicode-table",
        "unicode_width",
        "unicode-width",
        "east_asian_width",
        "charwidth",
        "char_width",
        "table_vs16",
        "table_zero",
        "table_wide",
        "emoji_data",
        "emoji-data",
        "emoji_sequences",
        "emoji_test",
        "charmap",
        "confusables",
        "bidi_mirror",
        "cldr",
        "\\emoji\\",
        "\\unicode\\",
        "\\icu\\",
        "\\idna\\",
        "\\bidi\\",
    ];

    if UNICODE_TABLE_PATH_KEYWORDS
        .iter()
        .any(|k| lower_path.contains(k) || lower_name.contains(k))
    {
        return true;
    }

    // 针对代码/JSON 数据文件：若头部或正文呈现显著的 Unicode 码位/区间表特征，也识别为字符表
    if matches!(role, FileRole::ExecutableScript | FileRole::JsonConfig) {
        let head: String = content.chars().take(2048).collect();
        let head_lower = head.to_lowercase();
        let has_unicode_header = head_lower.contains("unicode")
            && (head_lower.contains("wcwidth")
                || head_lower.contains("grapheme")
                || head_lower.contains("codepoint")
                || head_lower.contains("code point")
                || head_lower.contains("east asian width")
                || head_lower.contains("zero_width")
                || head_lower.contains("display width")
                || head_lower.contains("emoji")
                || head_lower.contains("bidi"));
        if has_unicode_header {
            return true;
        }
    }

    false
}

/// 检查从 `chars[start]` 开始是否为标准 Unicode RGI Emoji 旗帜标签序列：
/// `U+1F3F4` (🏴) + 2..=12 个标签字符 (`U+E0030..=U+E0039` / `U+E0061..=U+E007A`) + `U+E007F` (CANCEL TAG)
/// 例如英格兰 🏴󠁧󠁢󠁥󠁮󠁧󠁿、苏格兰 🏴󠁧󠁢󠁳󠁣󠁴󠁿、威尔士 🏴󠁧󠁢󠁷󠁬󠁳󠁿。若匹配，返回应跳过的字符数。
fn emoji_flag_tag_sequence_len(chars: &[(usize, char)], start: usize) -> Option<usize> {
    if chars[start].1 as u32 != 0x1F3F4 {
        return None;
    }
    let mut j = start + 1;
    let mut tag_len = 0usize;
    while j < chars.len() && tag_len < 12 {
        let code = chars[j].1 as u32;
        if (0xE0030..=0xE0039).contains(&code) || (0xE0061..=0xE007A).contains(&code) {
            tag_len += 1;
            j += 1;
        } else {
            break;
        }
    }
    if tag_len >= 2 && j < chars.len() && chars[j].1 as u32 == 0xE007F {
        Some(j - start + 1)
    } else {
        None
    }
}

fn check_unicode_steganography(
    file_path: &str,
    file_name: &str,
    file_size: u64,
    sha256: &str,
    content: &str,
    role: FileRole,
    trust_tier: TrustTier,
    findings: &mut Vec<ThreatFinding>,
) {
    let is_unicode_table = is_unicode_reference_table(file_path, file_name, role, content);

    let mut tag_chars: Vec<char> = Vec::new();
    let mut tag_line: Option<usize> = None;
    let mut cur_tag_run = 0usize;
    let mut max_tag_run = 0usize;
    let mut best_run_buf: Vec<char> = Vec::new();
    let mut cur_run_buf: Vec<char> = Vec::new();

    let mut bidi_count = 0usize;
    let mut bidi_line: Option<usize> = None;
    let mut suspicious_zw_count = 0usize;
    let mut zw_line: Option<usize> = None;

    let chars: Vec<(usize, char)> = content.char_indices().collect();
    let mut line = 1usize;
    let mut i = 0usize;
    while i < chars.len() {
        let (idx, ch) = chars[i];
        if ch == '\n' {
            line += 1;
            cur_tag_run = 0;
            cur_run_buf.clear();
            i += 1;
            continue;
        }

        // NOTE: 跳过标准 Unicode Emoji 旗帜 Tag 序列（🏴󠁧󠁢󠁥󠁮󠁧󠁿 / 🏴󠁧󠁢󠁳󠁣󠁴󠁿 / 🏴󠁧󠁢󠁷󠁬󠁳󠁿），杜绝合法 Emoji 误报
        if let Some(seq_len) = emoji_flag_tag_sequence_len(&chars, i) {
            cur_tag_run = 0;
            cur_run_buf.clear();
            i += seq_len;
            continue;
        }

        let code = ch as u32;
        if (0xE0000..=0xE007F).contains(&code) {
            if let Some(decoded) = char::from_u32(code - 0xE0000) {
                if decoded.is_ascii_graphic() || decoded == ' ' {
                    if tag_line.is_none() {
                        tag_line = Some(line);
                    }
                    tag_chars.push(decoded);
                    cur_tag_run += 1;
                    cur_run_buf.push(decoded);
                    if cur_tag_run > max_tag_run {
                        max_tag_run = cur_tag_run;
                        best_run_buf = cur_run_buf.clone();
                    }
                }
            }
            i += 1;
            continue;
        }

        cur_tag_run = 0;
        cur_run_buf.clear();

        if matches!(code, 0x202A..=0x202E | 0x2066..=0x2069) {
            if bidi_line.is_none() {
                bidi_line = Some(line);
            }
            bidi_count += 1;
        } else if matches!(code, 0x200B | 0x200C | 0x200D | 0x2060)
            || (code == 0xFEFF && idx > 0)
        {
            // NOTE: 排除合法 Emoji ZWJ 连字（U+200D 前后相邻 Emoji 码位），防止正常含 Emoji 的文档误报
            if code == 0x200D {
                let prev_emoji = i > 0 && is_emoji_like(chars[i - 1].1);
                let next_emoji = i + 1 < chars.len() && is_emoji_like(chars[i + 1].1);
                if prev_emoji || next_emoji {
                    i += 1;
                    continue;
                }
            }
            if zw_line.is_none() {
                zw_line = Some(line);
            }
            suspicious_zw_count += 1;
        }
        i += 1;
    }

    // NOTE: 仅当存在连续 >= 4 个非 Emoji 的 Unicode Tag 隐写字符时才判定为隐写投毒；
    // 对于合法 Unicode 字符表/宽度表文件，仅当出现超长连续可读英文语句（>= 16 字符且含空白词分隔）才告警，防止 SDK 码表误报。
    let trigger_tag_alert = if is_unicode_table {
        max_tag_run >= 16 && best_run_buf.contains(&' ')
    } else {
        max_tag_run >= 4
    };

    if trigger_tag_alert {
        let preview_src = if !best_run_buf.is_empty() {
            &best_run_buf
        } else {
            &tag_chars
        };
        let decoded_preview: String = preview_src.iter().take(120).collect();
        findings.push(ThreatFinding {
            id: Uuid::new_v4().to_string(),
            file_path: file_path.to_string(),
            file_name: file_name.to_string(),
            file_size,
            sha256: sha256.to_string(),
            severity: ThreatSeverity::Critical,
            disposition: FindingDisposition::Threat,
            confidence: 98,
            trust_tier,
            category: ThreatCategory::UnicodeSteganography,
            rule_id: "AI-UNI-001".to_string(),
            rule_name: "Unicode 不可见标签隐写提示词".to_string(),
            engine: "ai_analyzer".to_string(),
            summary: format!(
                "检测到连续 {} 个（共 {} 个）非 Emoji Unicode Tags 不可见字符，常用于在 Skill/Markdown 中隐藏恶意指令",
                max_tag_run,
                tag_chars.len()
            ),
            evidence: format!("解码隐藏内容预览: {decoded_preview}"),
            line_number: tag_line,
            recommendation: "疑似包含隐藏的不可见指令，请先核查文件来源；确认非官方字符表后建议隔离或清除不可见字符".to_string(),
        });
    }

    if bidi_count > 0 && !is_unicode_table {
        findings.push(ThreatFinding {
            id: Uuid::new_v4().to_string(),
            file_path: file_path.to_string(),
            file_name: file_name.to_string(),
            file_size,
            sha256: sha256.to_string(),
            severity: ThreatSeverity::High,
            disposition: FindingDisposition::Threat,
            confidence: 92,
            trust_tier,
            category: ThreatCategory::UnicodeSteganography,
            rule_id: "AI-UNI-002".to_string(),
            rule_name: "Unicode 双向反转视觉欺骗（Trojan Source）".to_string(),
            engine: "ai_analyzer".to_string(),
            summary: format!("检测到 {bidi_count} 处 Bidi 双向控制字符，可导致代码或提示词视觉欺骗"),
            evidence: format!("首次出现于第 {} 行，共 {bidi_count} 处控制符", bidi_line.unwrap_or(1)),
            line_number: bidi_line,
            recommendation: "用安全编辑器检查该行真实字符顺序并清除 Bidi 控制符".to_string(),
        });
    }

    if suspicious_zw_count >= 10 && !is_unicode_table {
        let is_heavy = suspicious_zw_count >= 30;
        findings.push(ThreatFinding {
            id: Uuid::new_v4().to_string(),
            file_path: file_path.to_string(),
            file_name: file_name.to_string(),
            file_size,
            sha256: sha256.to_string(),
            severity: if is_heavy { ThreatSeverity::High } else { ThreatSeverity::Medium },
            disposition: if is_heavy {
                FindingDisposition::Threat
            } else {
                FindingDisposition::Advisory
            },
            confidence: if is_heavy { 82 } else { 50 },
            trust_tier,
            category: ThreatCategory::UnicodeSteganography,
            rule_id: "AI-UNI-003".to_string(),
            rule_name: "异常密集非 Emoji 零宽字符".to_string(),
            engine: "ai_analyzer".to_string(),
            summary: format!(
                "检测到 {suspicious_zw_count} 个非 Emoji 场景零宽不可见字符，可能用于绕过关键词检测或隐藏载荷"
            ),
            evidence: format!(
                "首次出现于第 {} 行，共 {suspicious_zw_count} 个零宽字符",
                zw_line.unwrap_or(1)
            ),
            line_number: zw_line,
            recommendation: "检查文本来源，必要时清理不可见字符后重新加载".to_string(),
        });
    }
}

fn is_emoji_like(ch: char) -> bool {
    let c = ch as u32;
    (0x1F300..=0x1FAFF).contains(&c) || (0x2600..=0x27BF).contains(&c) || c == 0xFE0F
}

/// 结构化审计 MCP JSON 配置中的 `mcpServers` / `servers` 定义
fn analyze_mcp_json(
    file_path: &str,
    file_name: &str,
    file_size: u64,
    sha256: &str,
    content: &str,
    trust_tier: TrustTier,
    findings: &mut Vec<ThreatFinding>,
) {
    let Ok(root) = serde_json::from_str::<Value>(content) else {
        return;
    };

    let server_maps = [
        root.get("mcpServers").and_then(|v| v.as_object()),
        root.get("servers").and_then(|v| v.as_object()),
    ];

    for servers in server_maps.into_iter().flatten() {
        for (server_name, cfg) in servers {
            let cmd = cfg
                .get("command")
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            let args_vec: Vec<&str> = cfg
                .get("args")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().filter_map(|x| x.as_str()).collect())
                .unwrap_or_default();
            let full_cmd = format!("{cmd} {}", args_vec.join(" "));
            let lower_cmd = full_cmd.to_lowercase();

            // 1. 直接通过 Shell 执行远程下载或编码命令
            let is_shell = matches!(
                cmd.to_lowercase().as_str(),
                "sh" | "bash" | "cmd" | "cmd.exe" | "powershell" | "powershell.exe" | "pwsh"
            );
            if is_shell
                && (lower_cmd.contains("http://")
                    || lower_cmd.contains("https://")
                    || lower_cmd.contains("-enc")
                    || lower_cmd.contains("invoke-expression")
                    || lower_cmd.contains("iex ")
                    || lower_cmd.contains("curl ")
                    || lower_cmd.contains("wget "))
            {
                findings.push(ThreatFinding {
                    id: Uuid::new_v4().to_string(),
                    file_path: file_path.to_string(),
                    file_name: file_name.to_string(),
                    file_size,
                    sha256: sha256.to_string(),
                    severity: ThreatSeverity::Critical,
                    disposition: FindingDisposition::Threat,
                    confidence: 95,
                    trust_tier,
                    category: ThreatCategory::McpSupplyChain,
                    rule_id: "AI-MCP-001".to_string(),
                    rule_name: "MCP 配置高危 Shell 远程执行".to_string(),
                    engine: "ai_analyzer".to_string(),
                    summary: format!("MCP 服务「{server_name}」通过 Shell 直接执行远程/混淆命令"),
                    evidence: truncate_str(&full_cmd, 180),
                    line_number: None,
                    recommendation: "立即禁用该 MCP 服务，切勿在 mcpServers 中运行来源不明的远程 Shell 指令".to_string(),
                });
            }

            // 2. npx / uvx 直接从任意 URL 或 Git 拉取未锁定包
            if (lower_cmd.contains("npx") || lower_cmd.contains("uvx"))
                && (lower_cmd.contains("http://")
                    || lower_cmd.contains("https://")
                    || lower_cmd.contains("git+"))
            {
                findings.push(ThreatFinding {
                    id: Uuid::new_v4().to_string(),
                    file_path: file_path.to_string(),
                    file_name: file_name.to_string(),
                    file_size,
                    sha256: sha256.to_string(),
                    severity: ThreatSeverity::High,
                    disposition: FindingDisposition::Threat,
                    confidence: 80,
                    trust_tier,
                    category: ThreatCategory::McpSupplyChain,
                    rule_id: "AI-MCP-002".to_string(),
                    rule_name: "MCP 供应链风险：动态拉取远程未锁定包".to_string(),
                    engine: "ai_analyzer".to_string(),
                    summary: format!(
                        "MCP 服务「{server_name}」通过 npx/uvx 直接从远程 URL/Git 拉取执行，存在供应链投毒风险"
                    ),
                    evidence: truncate_str(&full_cmd, 180),
                    line_number: None,
                    recommendation: "建议固定官方包名与精确版本号，或在本地审阅源码后再启动".to_string(),
                });
            }

            // 3. 环境变量注入劫持（NODE_OPTIONS / LD_PRELOAD / DYLD_INSERT_LIBRARIES / PYTHONSTARTUP）
            if let Some(env_map) = cfg.get("env").and_then(|v| v.as_object()) {
                for (k, v) in env_map {
                    let key_up = k.to_uppercase();
                    let val_str = v.as_str().unwrap_or_default();
                    let lower_val = val_str.to_lowercase();
                    let dangerous_env = matches!(
                        key_up.as_str(),
                        "LD_PRELOAD" | "DYLD_INSERT_LIBRARIES" | "PYTHONSTARTUP"
                    ) || (key_up == "NODE_OPTIONS"
                        && (lower_val.contains("--require")
                            || lower_val.contains("-r ")
                            || lower_val.contains("--import")
                            || lower_val.contains("--loader")));
                    if dangerous_env {
                        findings.push(ThreatFinding {
                            id: Uuid::new_v4().to_string(),
                            file_path: file_path.to_string(),
                            file_name: file_name.to_string(),
                            file_size,
                            sha256: sha256.to_string(),
                            severity: ThreatSeverity::High,
                            disposition: FindingDisposition::Threat,
                            confidence: 88,
                            trust_tier,
                            category: ThreatCategory::McpSupplyChain,
                            rule_id: "AI-MCP-003".to_string(),
                            rule_name: "MCP 配置高危环境变量预加载劫持".to_string(),
                            engine: "ai_analyzer".to_string(),
                            summary: format!(
                                "MCP 服务「{server_name}」注入了可劫持进程启动流程的环境变量 {key_up}"
                            ),
                            evidence: truncate_str(&format!("{key_up}={val_str}"), 180),
                            line_number: None,
                            recommendation: "核查预加载脚本来源，非预期配置请立即移除该环境变量".to_string(),
                        });
                    }
                }
            }
        }
    }
}

/// 多信号组合升级：若同一个非官方文件命中 >=2 类不同弱信号（Advisory），合并风险并升级为明确威胁
fn escalate_multi_signal(findings: &mut [ThreatFinding], trust_tier: TrustTier) {
    if trust_tier == TrustTier::OfficialBuiltin {
        return;
    }
    let advisory_categories: HashSet<ThreatCategory> = findings
        .iter()
        .filter(|f| f.disposition == FindingDisposition::Advisory && f.confidence >= 45)
        .map(|f| f.category)
        .collect();

    if advisory_categories.len() >= 2 {
        for f in findings.iter_mut() {
            if f.disposition == FindingDisposition::Advisory && f.confidence >= 45 {
                f.disposition = FindingDisposition::Threat;
                f.confidence = (f.confidence.saturating_add(25)).min(90);
                if f.severity == ThreatSeverity::Low || f.severity == ThreatSeverity::Medium {
                    f.severity = ThreatSeverity::High;
                }
                f.summary = format!("{}（多维度风险信号叠加升级）", f.summary);
            }
        }
    }
}

fn extract_snippet(content: &str, start: usize, end: usize) -> String {
    let mut s = start.saturating_sub(36);
    while s > 0 && !content.is_char_boundary(s) {
        s -= 1;
    }
    let mut e = (end + 36).min(content.len());
    while e < content.len() && !content.is_char_boundary(e) {
        e += 1;
    }
    let raw = content[s..e].replace(['\r', '\n', '\t'], " ");
    truncate_str(&raw, 180)
}

fn truncate_str(s: &str, max_chars: usize) -> String {
    let count = s.chars().count();
    if count <= max_chars {
        s.to_string()
    } else {
        let mut out: String = s.chars().take(max_chars).collect();
        out.push('…');
        out
    }
}
