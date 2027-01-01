//! 基于 VirusTotal YARA-X（纯 Rust）的病毒木马与恶意脚本扫描引擎（V2 精准规则版）
//!
//! - 收紧内置规则条件，消除跨全文松散匹配误报；
//! - 通过 `scope = "script_or_binary"` 避免把纯 Markdown 说明文档误报为活跃木马；
//! - 自动加载 `%LOCALAPPDATA%\CizhenyuClean\rules\` 目录下的自定义或社区开源 `.yar`/`.yara` 规则。

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use uuid::Uuid;
use yara_x::{Compiler, MetaValue, Rules, Scanner};

use crate::core::registry::app_data_dir;
use crate::core::security::ai_analyzer::FileRole;
use crate::core::security::models::{
    FindingDisposition, ThreatCategory, ThreatFinding, ThreatSeverity, TrustTier,
};

/// 内置精选高精准 YARA 规则（开箱即用，离线运行）
const BUILTIN_YARA_RULES: &str = r#"
rule CizhenyuClean_EICAR_Test_File {
    meta:
        rule_id = "YARA-TEST-001"
        title = "EICAR 标准反病毒测试样本"
        severity = "high"
        category = "malware_signature"
        scope = "any"
        summary = "命中国际通用 EICAR 反病毒测试特征串（用于验证病毒扫描引擎工作正常）"
        recommendation = "如为你自行创建的测试文件，可直接忽略或移入隔离区验证还原流程"
    strings:
        $eicar = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
    condition:
        $eicar
}

rule CizhenyuClean_PowerShell_Download_Cradle {
    meta:
        rule_id = "YARA-PS-001"
        title = "PowerShell 远程下载并内存执行木马特征"
        severity = "critical"
        category = "malware_signature"
        scope = "script_or_binary"
        summary = "检测到典型的 PowerShell Net.WebClient 下载并 IEX 内存加载，或隐藏窗口绕过策略下载行为"
        recommendation = "高度疑似木马释放器（Dropper），建议立即移入隔离区"
    strings:
        $iex1 = "Invoke-Expression" nocase
        $iex2 = "IEX(" nocase
        $iex3 = "IEX (" nocase
        $wc = "Net.WebClient" nocase
        $dl1 = "DownloadString" nocase
        $dl2 = "DownloadData" nocase
        $bypass = "-ExecutionPolicy Bypass" nocase
        $hidden = "-WindowStyle Hidden" nocase
        $http = "http" nocase
    condition:
        ($wc and any of ($dl*) and any of ($iex*)) or ($bypass and $hidden and ($dl1 or $dl2) and $http)
}

rule CizhenyuClean_Reverse_Shell_Payload {
    meta:
        rule_id = "YARA-REV-001"
        title = "疑似反弹 Shell 后门载荷"
        severity = "critical"
        category = "malware_signature"
        scope = "script_or_binary"
        summary = "检测到典型的跨平台反弹 Shell 命令或 Socket 重定向后门特征"
        recommendation = "立即移入隔离区，并排查系统进程与计划任务"
    strings:
        $bash1 = "/dev/tcp/" ascii
        $bash2 = "bash -i >&" ascii
        $py1 = "socket.socket(" ascii
        $py2 = "os.dup2(" ascii
        $py3 = "pty.spawn(" ascii
        $sh = "/bin/sh" ascii
        $ps1 = "System.Net.Sockets.TCPClient" nocase
        $ps2 = "GetStream()" nocase
        $ps3 = "iex" nocase
    condition:
        ($bash1 and $bash2) or ($py1 and $py2 and $py3 and $sh) or ($ps1 and $ps2 and $ps3)
}

rule CizhenyuClean_Credential_Stealer_Script {
    meta:
        rule_id = "YARA-STEAL-001"
        title = "疑似浏览器凭据窃密脚本特征"
        severity = "critical"
        category = "credential_exfiltration"
        scope = "script_or_binary"
        summary = "检测到同时访问浏览器敏感凭据数据库与 DPAPI 解密或 Webhook 外发的窃密器特征"
        recommendation = "立即隔离该文件，并尽快修改已保存的浏览器密码与 API 密钥"
    strings:
        $chrome = "User Data\\Default\\Login Data" nocase
        $dpapi = "CryptUnprotectData" nocase
        $discord = "discord.com/api/webhooks/" nocase
        $tg = "api.telegram.org/bot" nocase
    condition:
        $chrome and ($dpapi or $discord or $tg)
}

rule CizhenyuClean_Suspicious_Batch_Dropper {
    meta:
        rule_id = "YARA-BAT-001"
        title = "可疑批处理/MSHTA 静默下载释放器"
        severity = "high"
        category = "malware_signature"
        scope = "script_or_binary"
        summary = "检测到使用 certutil/bitsadmin/mshta 静默拉取并执行远程载荷的典型木马手法"
        recommendation = "核查脚本来源，非信任工具请立即移入隔离区"
    strings:
        $cert = "certutil" nocase
        $urlcache = "-urlcache" nocase
        $split = "-split" nocase
        $bits = "bitsadmin" nocase
        $transfer = "/transfer" nocase
        $mshta = "mshta" nocase
        $vbs = "vbscript:" nocase
        $js = "javascript:" nocase
        $http = "http" nocase
    condition:
        ($cert and $urlcache and $split and $http) or ($bits and $transfer and $http) or ($mshta and ($vbs or $js) and $http)
}
"#;

pub struct CompiledYaraBundle {
    pub rules: Arc<Rules>,
    pub builtin_count: usize,
    pub custom_count: usize,
}

/// 自定义 YARA 规则目录 `%LOCALAPPDATA%\CizhenyuClean\rules`
pub fn custom_rules_dir() -> PathBuf {
    app_data_dir().join("rules")
}

fn bundle_cache() -> &'static Mutex<Option<Arc<CompiledYaraBundle>>> {
    static CACHE: OnceLock<Mutex<Option<Arc<CompiledYaraBundle>>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(None))
}

/// 获取（或首次编译）YARA-X 规则集
pub fn get_or_compile_bundle() -> Result<Arc<CompiledYaraBundle>, String> {
    let mut guard = bundle_cache().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(existing) = guard.as_ref() {
        return Ok(existing.clone());
    }
    let compiled = Arc::new(compile_rules_bundle()?);
    *guard = Some(compiled.clone());
    Ok(compiled)
}

/// 强制重新加载规则库（用户放入新的开源 `.yar` 规则后调用）
pub fn reload_rules_bundle() -> Result<Arc<CompiledYaraBundle>, String> {
    let compiled = Arc::new(compile_rules_bundle()?);
    let mut guard = bundle_cache().lock().unwrap_or_else(|e| e.into_inner());
    *guard = Some(compiled.clone());
    Ok(compiled)
}

fn compile_rules_bundle() -> Result<CompiledYaraBundle, String> {
    let mut compiler = Compiler::new();
    compiler
        .add_source(BUILTIN_YARA_RULES)
        .map_err(|e| format!("内置 YARA 规则编译失败: {e}"))?;

    let builtin_count = count_rule_headers(BUILTIN_YARA_RULES);
    let mut custom_count = 0usize;

    let dir = custom_rules_dir();
    let _ = fs::create_dir_all(&dir);
    for entry in walkdir::WalkDir::new(&dir)
        .max_depth(2)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let ext = p
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        if ext != "yar" && ext != "yara" {
            continue;
        }
        let Ok(source) = fs::read_to_string(p) else {
            continue;
        };
        // NOTE: 先在独立临时编译器中校验单个外部规则文件，避免某条损坏的社区规则拖垮整个引擎
        let mut probe = Compiler::new();
        if probe.add_source(source.as_str()).is_ok() {
            if compiler.add_source(source.as_str()).is_ok() {
                custom_count += count_rule_headers(&source);
            }
        }
    }

    let rules = Arc::new(compiler.build());
    Ok(CompiledYaraBundle {
        rules,
        builtin_count,
        custom_count,
    })
}

fn count_rule_headers(src: &str) -> usize {
    src.lines()
        .filter(|line| {
            let trimmed = line.trim_start();
            trimmed.starts_with("rule ") || trimmed.starts_with("private rule ")
        })
        .count()
}

/// 使用 YARA-X 对内存字节切片执行扫描（支持按文件角色跳过纯文档误报规则）
pub fn scan_bytes_with_yara(
    rules: &Rules,
    path: &Path,
    file_size: u64,
    sha256: &str,
    data: &[u8],
    role: FileRole,
    trust_tier: TrustTier,
) -> Vec<ThreatFinding> {
    let mut scanner = Scanner::new(rules);
    let Ok(results) = scanner.scan(data) else {
        return Vec::new();
    };

    let file_path = path.to_string_lossy().into_owned();
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown")
        .to_string();

    let mut findings = Vec::new();
    for rule in results.matching_rules() {
        let ident = rule.identifier().to_string();
        let mut rule_id = ident.clone();
        let mut title = ident.clone();
        let mut severity = ThreatSeverity::High;
        let mut category = ThreatCategory::MalwareSignature;
        // NOTE: 社区/外部规则若未显式声明 scope，默认限定为 script_or_binary，避免对普通文档/源码大面积误报
        let mut scope: Option<String> = None;
        let mut summary = format!("命中 YARA 特征规则 {ident}");
        let mut recommendation =
            "命中社区通用启发式规则，建议先使用 Defender 或云端多引擎复核确认后再决定是否隔离"
                .to_string();

        for (key, val) in rule.metadata() {
            if let MetaValue::String(s) = val {
                match key {
                    "rule_id" => rule_id = s.to_string(),
                    "title" | "description" => title = s.to_string(),
                    "summary" => summary = s.to_string(),
                    "recommendation" => recommendation = s.to_string(),
                    "scope" => scope = Some(s.to_lowercase()),
                    "severity" => {
                        severity = match s.to_lowercase().as_str() {
                            "critical" => ThreatSeverity::Critical,
                            "high" => ThreatSeverity::High,
                            "medium" => ThreatSeverity::Medium,
                            _ => ThreatSeverity::Low,
                        };
                    }
                    "category" => {
                        category = match s.to_lowercase().as_str() {
                            "prompt_injection" => ThreatCategory::PromptInjection,
                            "credential_exfiltration" => ThreatCategory::CredentialExfiltration,
                            "mcp_supply_chain" => ThreatCategory::McpSupplyChain,
                            "ai_worm_persistence" => ThreatCategory::AiWormPersistence,
                            _ => ThreatCategory::MalwareSignature,
                        };
                    }
                    _ => {}
                }
            }
        }

        let is_builtin = rule_id.starts_with("YARA-");
        let effective_scope = scope.as_deref().unwrap_or(if is_builtin {
            "any"
        } else {
            "script_or_binary"
        });

        // NOTE: 纯 Markdown 文档不运行 script_or_binary 作用域的木马规则，避免说明文档示例误报
        if effective_scope == "script_or_binary" && role == FileRole::MarkdownDoc {
            continue;
        }

        let mut matched_patterns = Vec::new();
        for pat in rule.patterns() {
            matched_patterns.push(pat.identifier().to_string());
        }
        let evidence = if matched_patterns.is_empty() {
            format!("命中 YARA 规则: {ident}")
        } else {
            format!("命中特征标识: {}", matched_patterns.join(", "))
        };

        // NOTE: 社区通用启发式规则（如 Neo23x0 gen_*）面向 SOC 威胁狩猎，单条命中默认归为 Suspicious（待复核），
        // 仅在二阶段 Defender/AMSI 或云端多引擎共识确认后才升级为红色 Threat，避免终端大量误报。
        let (disposition, confidence) = if is_builtin {
            (FindingDisposition::Threat, 92)
        } else {
            (FindingDisposition::Suspicious, 65)
        };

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
            category,
            rule_id,
            rule_name: title,
            engine: if is_builtin {
                "yara_x".to_string()
            } else {
                "yara_community".to_string()
            },
            summary,
            evidence,
            line_number: None,
            recommendation,
        });
    }

    findings
}
