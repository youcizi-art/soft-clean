//! 安全扫描、白名单、Windows Defender 复核与隔离区数据模型

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ThreatSeverity {
    Critical,
    High,
    Medium,
    Low,
}

/// 处置分级：确诊高危威胁 / 可疑待复核 / 安全审查提示
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FindingDisposition {
    /// 高置信度确诊威胁（计入红色告警角标，支持移入隔离区）
    Threat,
    /// 可疑待复核（单条社区 YARA 或未证实启发式线索，引导 Defender/云端复核而非默认诱导隔离）
    Suspicious,
    /// 安全审查提示（官方域名安装命令、文档讨论关键词等，默认不标红、不直接提供隔离按钮）
    Advisory,
}

/// 文件来源信任层级
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TrustTier {
    /// IDE / Agent 官方内置系统目录（绝不豁免硬恶意特征，但弱信号降级为审查提示）
    OfficialBuiltin,
    /// 普通用户或第三方目录
    Standard,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ThreatCategory {
    /// 提示词注入 / 角色劫持 / 越狱
    PromptInjection,
    /// Unicode 隐形标签字符 / 零宽字符 / Bidi 视觉欺骗
    UnicodeSteganography,
    /// MCP 配置命令注入 / 供应链投毒 / 环境变量劫持
    McpSupplyChain,
    /// 敏感凭证窃取或外泄行为（含 Markdown 图片外泄）
    CredentialExfiltration,
    /// AI 规则文件篡改 / 持久化自我传播
    AiWormPersistence,
    /// 传统病毒木马 / YARA 规则命中
    MalwareSignature,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScanMode {
    /// 本机 AI Agent / Skill / MCP 一键体检
    AiAudit,
    /// 高危目录病毒木马快扫（下载 / Temp / 启动项）
    QuickMalware,
    /// 自定义目录或单文件深度扫描
    CustomPath,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AiAssetKind {
    AgentConfig,
    McpConfig,
    SkillFile,
    RuleFile,
    HookOrScript,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAssetItem {
    pub tool_name: String,
    pub kind: AiAssetKind,
    pub trust_tier: TrustTier,
    pub path: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreatFinding {
    pub id: String,
    pub file_path: String,
    pub file_name: String,
    pub file_size: u64,
    pub sha256: String,
    pub severity: ThreatSeverity,
    pub disposition: FindingDisposition,
    /// 置信度评分（0-100）
    pub confidence: u8,
    pub trust_tier: TrustTier,
    pub category: ThreatCategory,
    pub rule_id: String,
    pub rule_name: String,
    pub engine: String,
    pub summary: String,
    pub evidence: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line_number: Option<usize>,
    pub recommendation: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityScanProgress {
    pub scanned_files: u64,
    pub total_candidates: u64,
    pub threats_found: u64,
    pub advisories_found: u64,
    pub current_path: String,
    pub stage: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityScanReport {
    pub mode: ScanMode,
    pub target_label: String,
    pub scanned_files: u64,
    pub skipped_files: u64,
    pub whitelisted_skipped: u64,
    pub duration_ms: u64,
    pub yara_rule_count: usize,
    pub discovered_ai_assets: Vec<AiAssetItem>,
    /// 高置信度确诊威胁列表
    pub findings: Vec<ThreatFinding>,
    /// 可疑待复核列表（未经过二阶段确诊的单点启发式或社区规则命中）
    #[serde(default)]
    pub suspicious: Vec<ThreatFinding>,
    /// 安全审查提示列表（低风险 / 官方域名安装命令 / 弱信号）
    pub advisories: Vec<ThreatFinding>,
    pub cancelled: bool,
    /// 是否存在可续扫的断点快照（仅在中断扫描且断点落盘后为 true）
    pub resumable: bool,
}

/// 安全扫描断点快照（持久化于应用数据目录，支持中断后从断点续扫）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityScanCheckpoint {
    pub mode: ScanMode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_path: Option<String>,
    pub target_label: String,
    /// 多根目录模式（QuickMalware）当前所在根目录索引
    #[serde(default)]
    pub root_index: usize,
    /// 上一批完整扫完的最后一个文件相对路径组件，用于确定性字典序子树快进
    #[serde(default)]
    pub resume_after_components: Vec<String>,
    /// AI 生态体检模式已扫完的资产索引
    #[serde(default)]
    pub ai_resume_index: usize,
    pub scanned_files: u64,
    pub skipped_files: u64,
    pub whitelisted_skipped: u64,
    pub elapsed_ms: u64,
    #[serde(default)]
    pub discovered_ai_assets: Vec<AiAssetItem>,
    #[serde(default)]
    pub findings: Vec<ThreatFinding>,
    #[serde(default)]
    pub suspicious: Vec<ThreatFinding>,
    #[serde(default)]
    pub advisories: Vec<ThreatFinding>,
    pub saved_at: String,
}

/// 断点摘要（供安全扫描首页展示快捷「继续扫描」入口）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityCheckpointSummary {
    pub mode: ScanMode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_path: Option<String>,
    pub target_label: String,
    pub scanned_files: u64,
    pub threats_found: usize,
    #[serde(default)]
    pub suspicious_found: usize,
    pub advisories_found: usize,
    pub saved_at: String,
}

/// 云端威胁情报 API Key 脱敏状态（不向前端返回完整明文密钥）
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntelConfigStatus {
    pub has_virustotal_key: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub virustotal_key_masked: Option<String>,
    pub has_hybrid_analysis_key: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hybrid_analysis_key_masked: Option<String>,
}

/// LLM 二阶段语义复核引擎配置脱敏状态（支持 OpenAI 兼容 API 与本地 Ollama）
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmConfigStatus {
    pub configured: bool,
    pub endpoint: String,
    pub model: String,
    pub has_api_key: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub api_key_masked: Option<String>,
}

/// LLM 二阶段语义复核裁决结果
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmReviewResult {
    /// "malicious" | "suspicious" | "benign"
    pub verdict: String,
    pub confidence: u8,
    pub summary: String,
    pub reason: String,
    pub model_used: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QuarantineRecord {
    pub id: String,
    pub original_path: String,
    pub file_name: String,
    pub quarantine_path: String,
    pub sha256: String,
    pub size_bytes: u64,
    pub reason: String,
    pub severity: ThreatSeverity,
    pub quarantined_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WhitelistEntry {
    pub id: String,
    pub file_path: String,
    pub file_name: String,
    /// 绑定文件 SHA-256：若文件后续被篡改，哈希变化后自动失效并重新告警
    pub sha256: String,
    pub note: String,
    pub added_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DefenderCheckResult {
    pub available: bool,
    pub clean: bool,
    pub verdict: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityEngineInfo {
    pub yara_builtin_rules: usize,
    pub yara_custom_rules: usize,
    pub ai_rule_count: usize,
    pub custom_rules_dir: String,
    pub quarantine_count: usize,
    pub whitelist_count: usize,
    pub defender_available: bool,
    pub builtin_agent_profiles: Vec<crate::core::security::agent_baselines::AgentBaselineSummary>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_rules_update: Option<crate::core::security::rules_updater::RulesUpdateReport>,
}
