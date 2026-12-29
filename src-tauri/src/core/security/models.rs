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

/// 处置分级：明确威胁 vs 仅供参考的安全审查提示
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FindingDisposition {
    /// 高置信度威胁（计入红色告警角标，支持移入隔离区）
    Threat,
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
    /// 高置信度威胁列表
    pub findings: Vec<ThreatFinding>,
    /// 安全审查提示列表（低风险 / 官方域名安装命令 / 弱信号）
    pub advisories: Vec<ThreatFinding>,
    pub cancelled: bool,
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
