//! 本机 AI Agent / Skill / MCP / Rules 资产自动发现与来源信任分层模块

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use walkdir::WalkDir;

use crate::core::safe_fs::{is_reparse_point, trim_trailing_sep};
use crate::core::security::agent_baselines::{match_agent_baseline, trust_tier_for_zone};
use crate::core::security::models::{AiAssetItem, AiAssetKind, TrustTier};

/// 遍历时需要跳过的无关目录（依赖、构建产物、IDE 扩展打包目录、历史会话/日志目录）
/// NOTE: 排除 extensions/brain/projects/sessions/history 可避免把 IDE 自身打包 JS 或历史聊天记录误报为 AI 病毒
const SKIP_DIR_NAMES: &[&str] = &[
    "node_modules",
    ".git",
    "target",
    "dist",
    "build",
    "out",
    "vendor",
    "__pycache__",
    ".venv",
    "venv",
    "cache",
    "Cache",
    "GPUCache",
    "Code Cache",
    "logs",
    "blob_storage",
    "IndexedDB",
    "extensions",
    "brain",
    "projects",
    "sessions",
    "history",
    "telemetry",
    "backups",
    "transcripts",
    "file-history",
    "todos",
    "debug",
    "shell-snapshots",
];

/// 单文件体积上限（仅用于文本/脚本类 AI 资产发现，避免读取超大模型权重文件）
const MAX_AI_ASSET_BYTES: u64 = 5 * 1024 * 1024;

/// 判断目录名是否应被跳过
pub fn should_skip_dir(name: &str) -> bool {
    SKIP_DIR_NAMES.iter().any(|&s| s.eq_ignore_ascii_case(name))
}

/// 判断路径是否属于主流 IDE / Agent 的官方内置系统目录或签名程序本体
/// NOTE: 统一复用 `agent_baselines` 行为基线配置，官方目录仍严格检查硬恶意特征与越界行为
pub fn classify_trust_tier(path: &Path) -> TrustTier {
    trust_tier_for_zone(match_agent_baseline(path).zone)
}

/// 根据文件名与路径判断其所属 AI 资产类型
pub fn classify_ai_file(path: &Path) -> Option<AiAssetKind> {
    let file_name = path.file_name()?.to_str()?;
    let lower_name = file_name.to_lowercase();
    let lower_path = path.to_string_lossy().replace('/', "\\").to_lowercase();

    if lower_name == "skill.md"
        || (lower_path.contains("\\skills\\") || lower_path.contains("\\skills-cursor\\"))
            && lower_name.ends_with(".md")
    {
        return Some(AiAssetKind::SkillFile);
    }

    if lower_name == "mcp.json"
        || lower_name == ".mcp.json"
        || lower_name == "claude_desktop_config.json"
        || lower_name == "mcp_config.json"
        || (lower_name.contains("mcp") && lower_name.ends_with(".json"))
    {
        return Some(AiAssetKind::McpConfig);
    }

    if matches!(
        lower_name.as_str(),
        "claude.md"
            | "agents.md"
            | "gemini.md"
            | ".cursorrules"
            | ".windsurfrules"
            | ".clinerules"
            | ".roorules"
            | ".aider.conf.yml"
            | "copilot-instructions.md"
    ) || lower_name.ends_with(".mdc")
        || (lower_path.contains("\\rules\\") && lower_name.ends_with(".md"))
    {
        return Some(AiAssetKind::RuleFile);
    }

    if matches!(
        lower_name.as_str(),
        "settings.json" | "config.json" | "config.yaml" | "config.yml" | ".claude.json" | "profiles.yaml"
    ) && (lower_path.contains("\\.claude\\")
        || lower_path.ends_with("\\.claude.json")
        || lower_path.contains("\\.cursor\\")
        || lower_path.contains("\\.gemini\\")
        || lower_path.contains("\\.codex\\")
        || lower_path.contains("\\.windsurf\\")
        || lower_path.contains("\\.continue\\")
        || lower_path.contains("\\.cline\\")
        || lower_path.contains("\\.roo\\")
        || lower_path.contains("\\.augment\\")
        || lower_path.contains("\\.amp\\")
        || lower_path.contains("\\.goose\\")
        || lower_path.contains("\\.config\\goose\\")
        || lower_path.contains("\\.aws\\amazonq\\")
        || lower_path.contains("\\.warp\\")
        || lower_path.contains("\\.openhands\\")
        || lower_path.contains("\\.openclaw\\")
        || lower_path.contains("\\zed\\"))
    {
        return Some(AiAssetKind::AgentConfig);
    }

    if lower_path.contains("\\hooks\\")
        || lower_path.contains("\\skills\\")
        || lower_path.contains("\\skills-cursor\\")
        || lower_path.contains("\\mcp\\")
    {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_lowercase())
            .unwrap_or_default();
        if matches!(
            ext.as_str(),
            "py" | "js" | "mjs" | "cjs" | "ts" | "ps1" | "sh" | "bat" | "cmd" | "json" | "yaml" | "yml"
        ) {
            return Some(AiAssetKind::HookOrScript);
        }
    }

    None
}

/// 扫描本机常见 AI 工具（Claude / Cursor / Gemini / Codex / Windsurf / Continue / Cline / OpenClaw）配置与 Skill 资产
pub fn discover_local_ai_assets() -> Vec<AiAssetItem> {
    let mut roots: Vec<(&'static str, PathBuf, usize)> = Vec::new();

    if let Ok(profile) = std::env::var("USERPROFILE") {
        let home = PathBuf::from(&profile);
        roots.push(("Claude Code", home.join(".claude"), 5));
        roots.push(("Claude MCP", home.join(".claude.json"), 1));
        roots.push(("MCP 全局配置", home.join(".mcp.json"), 1));
        roots.push(("Cursor", home.join(".cursor"), 5));
        roots.push(("Gemini / Antigravity", home.join(".gemini"), 5));
        roots.push(("Codex", home.join(".codex"), 5));
        roots.push(("Windsurf", home.join(".windsurf"), 5));
        roots.push(("Codeium", home.join(".codeium"), 4));
        roots.push(("Continue", home.join(".continue"), 4));
        roots.push(("Cline", home.join(".cline"), 4));
        roots.push(("Roo Code", home.join(".roo"), 4));
        roots.push(("Augment Code", home.join(".augment"), 4));
        roots.push(("Sourcegraph Amp", home.join(".amp"), 4));
        roots.push(("Goose Agent", home.join(".config").join("goose"), 4));
        roots.push(("Amazon Q Developer", home.join(".aws").join("amazonq"), 4));
        roots.push(("Warp AI", home.join(".warp"), 4));
        roots.push(("OpenHands", home.join(".openhands"), 4));
        roots.push(("Aider", home.join(".aider.conf.yml"), 1));
        roots.push(("OpenClaw", home.join(".openclaw"), 5));
        roots.push(("Trae", home.join(".trae"), 4));
        roots.push(("Kiro", home.join(".kiro"), 4));
    }

    if let Ok(appdata) = std::env::var("APPDATA") {
        let roaming = PathBuf::from(&appdata);
        roots.push((
            "Claude Desktop",
            roaming.join("Claude").join("claude_desktop_config.json"),
            1,
        ));
        roots.push((
            "Cursor 配置",
            roaming.join("Cursor").join("User").join("settings.json"),
            1,
        ));
        roots.push((
            "VS Code 配置",
            roaming.join("Code").join("User").join("mcp.json"),
            1,
        ));
        roots.push(("Zed Editor", roaming.join("Zed").join("settings.json"), 1));
    }

    let mut seen = HashSet::new();
    let mut assets = Vec::new();

    for (tool_name, root, max_depth) in roots {
        if !root.exists() || is_reparse_point(&root) {
            continue;
        }

        if root.is_file() {
            if let Ok(meta) = fs::metadata(&root) {
                if meta.len() <= MAX_AI_ASSET_BYTES {
                    let norm = trim_trailing_sep(&root.to_string_lossy()).to_lowercase();
                    if seen.insert(norm) {
                        let kind = classify_ai_file(&root).unwrap_or(AiAssetKind::AgentConfig);
                        assets.push(AiAssetItem {
                            tool_name: tool_name.to_string(),
                            kind,
                            trust_tier: classify_trust_tier(&root),
                            path: root.to_string_lossy().into_owned(),
                            size_bytes: meta.len(),
                        });
                    }
                }
            }
            continue;
        }

        let mut it = WalkDir::new(&root)
            .max_depth(max_depth)
            .follow_links(false)
            .into_iter();
        while let Some(res) = it.next() {
            let Ok(entry) = res else {
                continue;
            };
            let p = entry.path();
            if entry.file_type().is_dir() {
                if entry.depth() > 0 {
                    if is_reparse_point(p)
                        || should_skip_dir(&entry.file_name().to_string_lossy())
                    {
                        it.skip_current_dir();
                    }
                }
                continue;
            }
            if is_reparse_point(p) {
                continue;
            }
            let Some(kind) = classify_ai_file(p) else {
                continue;
            };
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if meta.len() == 0 || meta.len() > MAX_AI_ASSET_BYTES {
                continue;
            }
            let norm = trim_trailing_sep(&p.to_string_lossy()).to_lowercase();
            if seen.insert(norm) {
                assets.push(AiAssetItem {
                    tool_name: tool_name.to_string(),
                    kind,
                    trust_tier: classify_trust_tier(p),
                    path: p.to_string_lossy().into_owned(),
                    size_bytes: meta.len(),
                });
            }
        }
    }

    assets.sort_by(|a, b| a.tool_name.cmp(&b.tool_name).then_with(|| a.path.cmp(&b.path)));
    assets
}
