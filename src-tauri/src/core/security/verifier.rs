//! 安全扫描二阶段（Stage 2）本地自动交叉复核引擎
//!
//! 借鉴 VirusTotal（签名减噪）与 Lakera（两阶段仲裁）架构：
//! 1. 对初筛命中的 `.exe/.dll/.msi/.ps1/.cat` 自动校验 Windows Authenticode 数字签名：
//!    有效签名可将单点启发式/社区 YARA 误报降级为 Advisory，被篡改签名直接升级为 Critical Threat；
//! 2. 对少量 Suspicious 待复核项（上限 20 个文件）自动联动本机 AMSI / Windows Defender 交叉验证：
//!    Defender/AMSI 命中则升级为确诊 Threat，未检出则保留在 Suspicious 并附注复核结论。

use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use crate::core::security::defender::{is_defender_available, verify_with_defender};
use crate::core::security::models::{FindingDisposition, ThreatFinding, ThreatSeverity};
use crate::core::security::signature::{verify_authenticode_signature, SignatureStatus};

/// 单次扫描收尾最多自动触发本机 Defender/AMSI 复核的文件数，避免大批量启发式命中拖慢收尾
const MAX_AUTO_DEFENDER_FILES: usize = 20;

fn is_signable_binary_or_script(path: &Path) -> bool {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    matches!(ext.as_str(), "exe" | "dll" | "msi" | "sys" | "ps1" | "cat")
}

/// 对 Stage 1 产出的 `findings` 与 `suspicious` 执行自动二阶段本地交叉复核与消噪
pub fn run_stage2_local_verification(
    findings: &mut Vec<ThreatFinding>,
    suspicious: &mut Vec<ThreatFinding>,
    advisories: &mut Vec<ThreatFinding>,
    cancel: &AtomicBool,
) {
    if cancel.load(Ordering::Relaxed) || (findings.is_empty() && suspicious.is_empty()) {
        return;
    }

    // 1. Authenticode 数字签名缓存校验（仅对可签名文件执行一次）
    let mut sig_cache: HashMap<String, SignatureStatus> = HashMap::new();
    for item in findings.iter().chain(suspicious.iter()) {
        if cancel.load(Ordering::Relaxed) {
            return;
        }
        let p = Path::new(&item.file_path);
        if is_signable_binary_or_script(p) && p.is_file() {
            sig_cache
                .entry(item.file_path.clone())
                .or_insert_with(|| verify_authenticode_signature(p));
        }
    }

    // 1a. 对有效数字签名的启发式/社区规则命中执行降噪（绝不豁免签名篡改告警与 EICAR 测试）
    let mut remaining_findings = Vec::with_capacity(findings.len());
    for mut item in findings.drain(..) {
        if let Some(&sig) = sig_cache.get(&item.file_path) {
            if sig == SignatureStatus::Valid
                && item.rule_id != "SIG-TAMPER-001"
                && item.rule_id != "YARA-TEST-001"
            {
                item.disposition = FindingDisposition::Advisory;
                item.severity = ThreatSeverity::Low;
                item.confidence = item.confidence.min(35);
                item.summary = format!(
                    "{}（已通过 Windows Authenticode 有效数字签名校验，极大概率为静态规则误报）",
                    item.summary
                );
                item.recommendation =
                    "该文件具备有效数字签名，默认已降级为安全提示，无需隔离".to_string();
                advisories.push(item);
                continue;
            }
        }
        remaining_findings.push(item);
    }
    *findings = remaining_findings;

    let mut remaining_suspicious = Vec::with_capacity(suspicious.len());
    for mut item in suspicious.drain(..) {
        if let Some(&sig) = sig_cache.get(&item.file_path) {
            match sig {
                SignatureStatus::Valid => {
                    item.disposition = FindingDisposition::Advisory;
                    item.severity = ThreatSeverity::Low;
                    item.confidence = item.confidence.min(30);
                    item.summary = format!(
                        "{}（已通过 Windows Authenticode 有效数字签名校验，自动降噪为提示）",
                        item.summary
                    );
                    item.recommendation = "文件具备有效数字签名，通常为正常软件组件，无需隔离".to_string();
                    advisories.push(item);
                    continue;
                }
                SignatureStatus::TamperedOrDistrusted(code) => {
                    item.disposition = FindingDisposition::Threat;
                    item.severity = ThreatSeverity::Critical;
                    item.confidence = 98;
                    item.summary = format!(
                        "{}（二阶段签名校验失败，数字签名疑似被篡改 status=0x{:08X}）",
                        item.summary, code as u32
                    );
                    item.recommendation = "数字签名完整性异常且命中可疑规则，建议立即隔离！".to_string();
                    findings.push(item);
                    continue;
                }
                _ => {}
            }
        }
        remaining_suspicious.push(item);
    }
    *suspicious = remaining_suspicious;

    // 2. 对剩余 Suspicious 项自动触发本机 AMSI / Defender 交叉验证（限额 20 个独立文件）
    if suspicious.is_empty() || !is_defender_available() || cancel.load(Ordering::Relaxed) {
        return;
    }

    let mut defender_cache: HashMap<String, (bool, String)> = HashMap::new();
    for item in suspicious.iter() {
        if cancel.load(Ordering::Relaxed) || defender_cache.len() >= MAX_AUTO_DEFENDER_FILES {
            break;
        }
        if defender_cache.contains_key(&item.file_path) {
            continue;
        }
        let p = Path::new(&item.file_path);
        if !p.is_file() {
            continue;
        }
        if let Ok(res) = verify_with_defender(&item.file_path) {
            if res.available {
                defender_cache.insert(item.file_path.clone(), (res.clean, res.verdict));
            }
        }
    }

    let mut final_suspicious = Vec::with_capacity(suspicious.len());
    for mut item in suspicious.drain(..) {
        if let Some((clean, verdict)) = defender_cache.get(&item.file_path) {
            if !clean {
                item.disposition = FindingDisposition::Threat;
                item.severity = ThreatSeverity::Critical;
                item.confidence = 98;
                item.summary = format!("{}（已由本机二阶段复核确诊：{verdict}）", item.summary);
                item.recommendation = "已被 Windows Defender / AMSI 交叉确认存在恶意风险，建议立即隔离".to_string();
                findings.push(item);
                continue;
            } else {
                item.summary = format!(
                    "{}（本机 Defender / AMSI 自动复核未检出已知病毒）",
                    item.summary
                );
            }
        }
        final_suspicious.push(item);
    }
    *suspicious = final_suspicious;
}
