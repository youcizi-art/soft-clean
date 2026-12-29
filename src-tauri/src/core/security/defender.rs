//! Windows Defender 原生交叉复核封装（零额外体积，复用系统最新病毒库）

use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::core::error::{RoomError, RoomResult};
use crate::core::security::ai_analyzer::{decode_text_bytes, is_text_auditable};
use crate::core::security::amsi::{scan_script_with_amsi, AmsiVerdict};
use crate::core::security::models::DefenderCheckResult;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// 定位系统自带的 `MpCmdRun.exe`
pub fn find_mpcmdrun() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(pf) = std::env::var("ProgramFiles") {
        candidates.push(
            PathBuf::from(pf)
                .join("Windows Defender")
                .join("MpCmdRun.exe"),
        );
    }
    if let Ok(pd) = std::env::var("ProgramData") {
        // 新版 Defender 平台更新目录
        let platform_dir = PathBuf::from(pd)
            .join("Microsoft")
            .join("Windows Defender")
            .join("Platform");
        if let Ok(entries) = std::fs::read_dir(platform_dir) {
            let mut dirs: Vec<PathBuf> = entries
                .filter_map(|e| e.ok())
                .map(|e| e.path())
                .filter(|p| p.is_dir())
                .collect();
            dirs.sort();
            if let Some(latest) = dirs.pop() {
                candidates.insert(0, latest.join("MpCmdRun.exe"));
            }
        }
    }
    candidates.into_iter().find(|p| p.is_file())
}

pub fn is_defender_available() -> bool {
    find_mpcmdrun().is_some()
}

/// 对单个可疑文件联合调用 Windows AMSI（脚本内存扫描）与 Defender CLI 执行只读交叉复核
pub fn verify_with_defender(path_str: &str) -> RoomResult<DefenderCheckResult> {
    let target = Path::new(path_str);
    if !target.exists() || !target.is_file() {
        return Err(RoomError::NotFound(path_str.to_string()));
    }

    // 1. 对脚本文本先走毫秒级 Windows 原生 AMSI 内存复核
    let mut amsi_note = String::new();
    if is_text_auditable(target) {
        if let Ok(bytes) = std::fs::read(target) {
            if bytes.len() <= 2 * 1024 * 1024 {
                if let Some(text) = decode_text_bytes(&bytes) {
                    match scan_script_with_amsi(path_str, &text) {
                        AmsiVerdict::Malicious(score) => {
                            return Ok(DefenderCheckResult {
                                available: true,
                                clean: false,
                                verdict: "Windows AMSI 确认检出恶意脚本！".into(),
                                detail: format!(
                                    "系统反恶意软件接口（AMSI）直接判定该脚本内容为恶意（score={score}），建议立即移入隔离区。"
                                ),
                            });
                        }
                        AmsiVerdict::Clean => {
                            amsi_note = "AMSI 脚本内存扫描：未命中。".to_string();
                        }
                        AmsiVerdict::Unavailable => {}
                    }
                }
            }
        }
    }

    let Some(exe) = find_mpcmdrun() else {
        return Ok(DefenderCheckResult {
            available: !amsi_note.is_empty(),
            clean: true,
            verdict: if amsi_note.is_empty() {
                "未检测到 Windows Defender".into()
            } else {
                "Windows AMSI 未发现已知恶意脚本".into()
            },
            detail: if amsi_note.is_empty() {
                "未在系统中找到 MpCmdRun.exe，请依赖本地 YARA-X 与人工审阅".into()
            } else {
                amsi_note
            },
        });
    };

    let output = Command::new(&exe)
        .args(["-Scan", "-ScanType", "3", "-File"])
        .arg(target)
        .arg("-DisableRemediation")
        .creation_flags(CREATE_NO_WINDOW)
        .output()?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let combined = if stderr.is_empty() {
        stdout
    } else if stdout.is_empty() {
        stderr
    } else {
        format!("{stdout}\n{stderr}")
    };

    match output.status.code() {
        Some(0) => Ok(DefenderCheckResult {
            available: true,
            clean: true,
            verdict: "Windows Defender / AMSI 未发现已知病毒木马".into(),
            detail: if combined.is_empty() {
                format!(
                    "{amsi_note}Defender 文件扫描通过（退出码 0）。注意：传统杀软通常不检测纯文本 AI 提示词注入。"
                )
            } else if amsi_note.is_empty() {
                combined
            } else {
                format!("{amsi_note}\n{combined}")
            },
        }),
        Some(2) => Ok(DefenderCheckResult {
            available: true,
            clean: false,
            verdict: "Windows Defender 确认检出威胁！".into(),
            detail: combined,
        }),
        other => Ok(DefenderCheckResult {
            available: true,
            clean: false,
            verdict: format!("Windows Defender 复核返回异常状态（code={:?}）", other),
            detail: combined,
        }),
    }
}
