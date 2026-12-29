//! 主流 AI Agent / IDE 内置行为基线白名单（Baseline Allowlist + Drift Detection）
//!
//! 核心原则：内置白名单**不是整目录放行**，而是定义正常官方软件的合法能力边界：
//! - 区域 A（SignedAppCore）：签名/只读程序本体目录，允许打包 JS 与内嵌 WASM/资源，
//!   但若可执行文件数字签名失效、或出现窃密 Webhook / 解码恶意载荷 / 木马 YARA，仍直接报 Critical；
//! - 区域 B（OfficialBuiltinSkill）：官方内置系统 Skill 目录，允许本软件官方域名 HTTPS 安装命令，
//!   一旦出现超出官方域名基线的远程执行、Unicode 隐写或隐瞒窃密指令，直接报高危威胁；
//! - 区域 C（UserMutableOrThirdParty）：用户自装第三方 Skill / MCP / 工作区文件，无默认豁免。

use std::path::Path;

use serde::Serialize;

use crate::core::safe_fs::trim_trailing_sep;
use crate::core::security::models::TrustTier;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AgentZone {
    /// 官方程序只读/签名本体（如 WindowsApps\Claude_*、Programs\cursor\resources\app\）
    SignedAppCore,
    /// 官方内置系统 Skill / 规则目录（如 .codex\skills\.system\、.cursor\skills-cursor\）
    OfficialBuiltinSkill,
    /// 用户可扩展区或第三方目录（最高严格度扫描）
    UserMutableOrThirdParty,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentBaselineSummary {
    pub id: String,
    pub name: String,
    pub vendor: String,
    pub allowed_domains: Vec<String>,
    pub core_markers: Vec<String>,
    pub builtin_skill_markers: Vec<String>,
}

pub struct AgentBaselineProfile {
    pub id: &'static str,
    pub name: &'static str,
    pub vendor: &'static str,
    /// 官方程序本体路径标记（小写反斜杠）
    pub core_markers: &'static [&'static str],
    /// 官方内置系统 Skill / 规则路径标记（小写反斜杠）
    pub builtin_skill_markers: &'static [&'static str],
    /// 该软件合法允许的官方 HTTPS 下载/安装域名
    pub allowed_domains: &'static [&'static str],
}

/// 通用官方基础设施可信发行域名（仅限 HTTPS 且在非恶意上下文中降级为审查提示）
pub const GLOBAL_TRUSTED_INSTALL_DOMAINS: &[&str] = &[
    "sh.rustup.rs",
    "astral.sh",
    "get.docker.com",
    "bun.sh",
    "brew.sh",
    "nodejs.org",
    "aka.ms",
    "deno.land",
    "get.pnpm.io",
    "pnpm.io",
    "mise.run",
    "starship.rs",
    "install.python-poetry.org",
];

/// 市面主流 Agent / AI IDE 内置行为基线清单
pub const BUILTIN_AGENT_PROFILES: &[AgentBaselineProfile] = &[
    AgentBaselineProfile {
        id: "claude",
        name: "Claude Desktop / Claude Code",
        vendor: "Anthropic, PBC",
        core_markers: &[
            "\\windowsapps\\claude_",
            "\\programs\\claude\\",
            "\\anthropicclaude\\",
        ],
        builtin_skill_markers: &[
            "\\.claude\\plugins\\official\\",
            "\\.claude\\plugins\\cache\\official\\",
        ],
        allowed_domains: &["claude.ai", "anthropic.com", "downloads.claude.ai"],
    },
    AgentBaselineProfile {
        id: "cursor",
        name: "Cursor",
        vendor: "Anysphere, Inc.",
        core_markers: &[
            "\\programs\\cursor\\resources\\",
            "\\cursor\\resources\\app\\",
        ],
        builtin_skill_markers: &["\\.cursor\\skills-cursor\\"],
        allowed_domains: &["cursor.com", "downloads.cursor.com", "origin.cursor.com"],
    },
    AgentBaselineProfile {
        id: "codex",
        name: "OpenAI Codex",
        vendor: "OpenAI",
        core_markers: &["\\programs\\codex\\", "\\windowsapps\\openai.codex"],
        builtin_skill_markers: &["\\.codex\\skills\\.system\\"],
        allowed_domains: &["openai.com", "chatgpt.com"],
    },
    AgentBaselineProfile {
        id: "antigravity",
        name: "Gemini / Antigravity",
        vendor: "Google LLC",
        core_markers: &["\\programs\\antigravity\\resources\\"],
        builtin_skill_markers: &["\\.gemini\\antigravity\\builtin\\"],
        allowed_domains: &["google.com", "googleapis.com", "ai.google.dev"],
    },
    AgentBaselineProfile {
        id: "windsurf",
        name: "Windsurf / Codeium",
        vendor: "Exafunction, Inc.",
        core_markers: &["\\programs\\windsurf\\resources\\"],
        builtin_skill_markers: &["\\.windsurf\\builtin\\", "\\.codeium\\windsurf\\builtin\\"],
        allowed_domains: &["windsurf.com", "codeium.com"],
    },
    AgentBaselineProfile {
        id: "vscode",
        name: "VS Code / GitHub Copilot",
        vendor: "Microsoft Corporation",
        core_markers: &[
            "\\microsoft vs code\\resources\\",
            "\\programs\\microsoft vs code\\resources\\",
        ],
        builtin_skill_markers: &[],
        allowed_domains: &["code.visualstudio.com", "microsoft.com", "github.com", "aka.ms"],
    },
    AgentBaselineProfile {
        id: "trae",
        name: "Trae",
        vendor: "ByteDance / Trae",
        core_markers: &["\\programs\\trae\\resources\\"],
        builtin_skill_markers: &["\\.trae\\builtin\\"],
        allowed_domains: &["trae.ai", "trae.cn"],
    },
    AgentBaselineProfile {
        id: "kiro",
        name: "Kiro",
        vendor: "Amazon Web Services",
        core_markers: &["\\programs\\kiro\\resources\\"],
        builtin_skill_markers: &["\\.kiro\\builtin\\"],
        allowed_domains: &["kiro.dev", "aws.amazon.com"],
    },
    AgentBaselineProfile {
        id: "ollama",
        name: "Ollama",
        vendor: "Ollama",
        core_markers: &["\\programs\\ollama\\"],
        builtin_skill_markers: &[],
        allowed_domains: &["ollama.com"],
    },
    AgentBaselineProfile {
        id: "lmstudio",
        name: "LM Studio",
        vendor: "LM Studio",
        core_markers: &["\\programs\\lm studio\\resources\\"],
        builtin_skill_markers: &[],
        allowed_domains: &["lmstudio.ai"],
    },
    AgentBaselineProfile {
        id: "cherrystudio",
        name: "Cherry Studio",
        vendor: "CherryHQ",
        core_markers: &["\\programs\\cherry studio\\resources\\"],
        builtin_skill_markers: &[],
        allowed_domains: &["cherry-ai.com"],
    },
    AgentBaselineProfile {
        id: "openclaw",
        name: "OpenClaw",
        vendor: "OpenClaw",
        core_markers: &["\\programs\\openclaw\\"],
        builtin_skill_markers: &["\\.openclaw\\builtin\\"],
        allowed_domains: &["openclaw.ai"],
    },
    // —— 拓展主流海外与开源 AI Agent / IDE 工具 ——
    AgentBaselineProfile {
        id: "zed",
        name: "Zed Editor AI",
        vendor: "Zed Industries, Inc.",
        core_markers: &["\\programs\\zed\\", "\\appdata\\local\\zed\\"],
        builtin_skill_markers: &["\\.config\\zed\\builtin\\"],
        allowed_domains: &["zed.dev", "cloud.zed.dev"],
    },
    AgentBaselineProfile {
        id: "jetbrains",
        name: "JetBrains AI / Junie",
        vendor: "JetBrains s.r.o.",
        core_markers: &["\\jetbrains\\", "\\programs\\jetbrains\\"],
        builtin_skill_markers: &["\\jetbrains\\junie\\builtin\\"],
        allowed_domains: &["jetbrains.com", "download.jetbrains.com"],
    },
    AgentBaselineProfile {
        id: "cline",
        name: "Cline",
        vendor: "Cline Bot Inc.",
        core_markers: &["\\extensions\\saoudrizwan.claude-dev-"],
        builtin_skill_markers: &["\\.cline\\builtin\\"],
        allowed_domains: &["cline.bot", "app.cline.bot"],
    },
    AgentBaselineProfile {
        id: "roocode",
        name: "Roo Code",
        vendor: "Roo Code",
        core_markers: &["\\extensions\\rooveterinaryinc.roo-cline-"],
        builtin_skill_markers: &["\\.roo\\builtin\\"],
        allowed_domains: &["roocode.com", "docs.roocode.com"],
    },
    AgentBaselineProfile {
        id: "continue",
        name: "Continue",
        vendor: "Continue Dev, Inc.",
        core_markers: &["\\extensions\\continue.continue-"],
        builtin_skill_markers: &["\\.continue\\builtin\\"],
        allowed_domains: &["continue.dev", "hub.continue.dev"],
    },
    AgentBaselineProfile {
        id: "augment",
        name: "Augment Code",
        vendor: "Augment Computing, Inc.",
        core_markers: &["\\extensions\\augment.vscode-augment-"],
        builtin_skill_markers: &["\\.augment\\builtin\\"],
        allowed_domains: &["augmentcode.com"],
    },
    AgentBaselineProfile {
        id: "amp",
        name: "Sourcegraph Cody / Amp",
        vendor: "Sourcegraph, Inc.",
        core_markers: &["\\extensions\\sourcegraph.cody-ai-"],
        builtin_skill_markers: &["\\.amp\\builtin\\", "\\.sourcegraph\\builtin\\"],
        allowed_domains: &["sourcegraph.com", "ampcode.com"],
    },
    AgentBaselineProfile {
        id: "aider",
        name: "Aider",
        vendor: "Aider AI",
        core_markers: &["\\site-packages\\aider\\"],
        builtin_skill_markers: &[],
        allowed_domains: &["aider.chat"],
    },
    AgentBaselineProfile {
        id: "devin",
        name: "Devin / Cognition",
        vendor: "Cognition AI, Inc.",
        core_markers: &["\\programs\\devin\\"],
        builtin_skill_markers: &["\\.devin\\builtin\\"],
        allowed_domains: &["cognition.ai", "devin.ai"],
    },
    AgentBaselineProfile {
        id: "openhands",
        name: "OpenHands (OpenDevin)",
        vendor: "All Hands AI",
        core_markers: &["\\site-packages\\openhands\\"],
        builtin_skill_markers: &["\\.openhands\\builtin\\"],
        allowed_domains: &["all-hands.dev", "docs.all-hands.dev"],
    },
    AgentBaselineProfile {
        id: "goose",
        name: "Goose Agent",
        vendor: "Block, Inc.",
        core_markers: &["\\programs\\goose\\"],
        builtin_skill_markers: &["\\.config\\goose\\builtin\\"],
        allowed_domains: &["block.github.io", "goose.dev"],
    },
    AgentBaselineProfile {
        id: "amazonq",
        name: "Amazon Q Developer",
        vendor: "Amazon Web Services",
        core_markers: &["\\extensions\\amazonwebservices.amazon-q-vscode-"],
        builtin_skill_markers: &["\\.aws\\amazonq\\builtin\\"],
        allowed_domains: &["aws.amazon.com", "desktop-release.q.us-east-1.amazonaws.com"],
    },
    AgentBaselineProfile {
        id: "warp",
        name: "Warp Terminal AI",
        vendor: "Warp Dev, Inc.",
        core_markers: &["\\programs\\warp\\", "\\appdata\\local\\warp\\"],
        builtin_skill_markers: &["\\.warp\\builtin\\"],
        allowed_domains: &["warp.dev", "releases.warp.dev"],
    },
    AgentBaselineProfile {
        id: "jan_anythingllm",
        name: "Jan / AnythingLLM",
        vendor: "Jan / Mintplex Labs",
        core_markers: &["\\programs\\jan\\", "\\programs\\anythingllm-desktop\\"],
        builtin_skill_markers: &[],
        allowed_domains: &["jan.ai", "anythingllm.com"],
    },
];

pub struct BaselineMatch {
    pub zone: AgentZone,
    pub profile: Option<&'static AgentBaselineProfile>,
}

/// 匹配路径所属的主流 Agent 档案与安全区域
pub fn match_agent_baseline(path: &Path) -> BaselineMatch {
    let norm = trim_trailing_sep(&path.to_string_lossy())
        .replace('/', "\\")
        .to_lowercase();

    for profile in BUILTIN_AGENT_PROFILES {
        if profile.core_markers.iter().any(|m| norm.contains(m)) {
            return BaselineMatch {
                zone: AgentZone::SignedAppCore,
                profile: Some(profile),
            };
        }
        if profile.builtin_skill_markers.iter().any(|m| norm.contains(m)) {
            return BaselineMatch {
                zone: AgentZone::OfficialBuiltinSkill,
                profile: Some(profile),
            };
        }
    }

    BaselineMatch {
        zone: AgentZone::UserMutableOrThirdParty,
        profile: None,
    }
}

/// 将区域映射为对外展示的 TrustTier
pub fn trust_tier_for_zone(zone: AgentZone) -> TrustTier {
    match zone {
        AgentZone::SignedAppCore | AgentZone::OfficialBuiltinSkill => TrustTier::OfficialBuiltin,
        AgentZone::UserMutableOrThirdParty => TrustTier::Standard,
    }
}

/// 校验远程安装域名是否在当前路径对应的合法白名单基线内
/// - 若属于某款内置 Agent 的官方目录，严格校验是否命中该软件允许域名或通用官方发行域名；
/// - 若不在允许列表内，视为**超出基线（Drift）**，绝不因处于官方目录而放行！
pub fn is_domain_within_baseline(host: &str, baseline: &BaselineMatch) -> bool {
    let host_matches = |d: &str| host == d || host.ends_with(&format!(".{d}"));

    if let Some(profile) = baseline.profile {
        if profile.allowed_domains.iter().any(|&d| host_matches(d)) {
            return true;
        }
    }
    if GLOBAL_TRUSTED_INSTALL_DOMAINS.iter().any(|&d| host_matches(d)) {
        return true;
    }
    // 对非特定官方目录的普通文档，也放行所有主流官方软件的 HTTPS 发行域名
    if baseline.zone == AgentZone::UserMutableOrThirdParty {
        return BUILTIN_AGENT_PROFILES
            .iter()
            .any(|p| p.allowed_domains.iter().any(|&d| host_matches(d)));
    }
    false
}

/// 导出内置 Agent 行为基线摘要供前端透明展示
pub fn list_builtin_agent_summaries() -> Vec<AgentBaselineSummary> {
    BUILTIN_AGENT_PROFILES
        .iter()
        .map(|p| AgentBaselineSummary {
            id: p.id.to_string(),
            name: p.name.to_string(),
            vendor: p.vendor.to_string(),
            allowed_domains: p.allowed_domains.iter().map(|s| (*s).to_string()).collect(),
            core_markers: p.core_markers.iter().map(|s| (*s).to_string()).collect(),
            builtin_skill_markers: p
                .builtin_skill_markers
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
        })
        .collect()
}
