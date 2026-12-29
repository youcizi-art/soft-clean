//! Windows 原生 Authenticode 数字签名校验（基于 wintrust.dll `WinVerifyTrust`）
//!
//! 用于对白名单 Agent 本体目录（`SignedAppCore`）中的 `.exe` / `.dll` 执行签名完整性校验：
//! 若官方程序的可执行文件被病毒感染或打补丁，数字签名会失效，从而立刻触发告警。

use std::ffi::c_void;
use std::path::Path;

use crate::core::safe_fs::to_wide_null;

#[repr(C)]
struct Guid {
    data1: u32,
    data2: u16,
    data3: u16,
    data4: [u8; 8],
}

#[repr(C)]
struct WinTrustFileInfo {
    cb_struct: u32,
    pcwsz_file_path: *const u16,
    h_file: *mut c_void,
    pg_known_subject: *mut Guid,
}

#[repr(C)]
struct WinTrustData {
    cb_struct: u32,
    p_policy_callback_data: *mut c_void,
    p_sip_client_data: *mut c_void,
    dw_ui_choice: u32,
    fdw_revocation_checks: u32,
    dw_union_choice: u32,
    p_file: *mut WinTrustFileInfo,
    dw_state_action: u32,
    h_wvt_state_data: *mut c_void,
    pwsz_url_reference: *const u16,
    dw_prov_flags: u32,
    dw_ui_context: u32,
    p_signature_settings: *mut c_void,
}

// WINTRUST_ACTION_GENERIC_VERIFY_V2: {00AAC56B-CD44-11d0-8CC2-00C04FC295EE}
const WINTRUST_ACTION_GENERIC_VERIFY_V2: Guid = Guid {
    data1: 0x00AA_C56B,
    data2: 0xCD44,
    data3: 0x11D0,
    data4: [0x8C, 0xC2, 0x00, 0xC0, 0x4F, 0xC2, 0x95, 0xEE],
};

const WTD_UI_NONE: u32 = 2;
const WTD_REVOKE_NONE: u32 = 0;
const WTD_CHOICE_FILE: u32 = 1;
const WTD_STATEACTION_VERIFY: u32 = 1;
const WTD_STATEACTION_CLOSE: u32 = 2;
const WTD_CACHE_ONLY_URL_RETRIEVAL: u32 = 0x0000_1000;

const TRUST_E_NOSIGNATURE: i32 = 0x800B_0100u32 as i32;
const TRUST_E_BAD_DIGEST: i32 = 0x8009_6010u32 as i32;
const TRUST_E_EXPLICIT_DISTRUST: i32 = 0x800B_0111u32 as i32;
const CERT_E_REVOKED: i32 = 0x800B_010Cu32 as i32;

#[link(name = "wintrust")]
extern "system" {
    fn WinVerifyTrust(hwnd: *mut c_void, pg_action_id: *mut Guid, p_wvt_data: *mut c_void) -> i32;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SignatureStatus {
    /// 数字签名有效且完整性校验通过
    Valid,
    /// 文件没有数字签名
    Unsigned,
    /// 签名哈希不匹配或证书已被吊销/明确不信任（高度疑似被感染篡改！）
    TamperedOrDistrusted(i32),
    /// 其他校验状态（如证书链过期或离线不可验证）
    UntrustedOther(i32),
}

/// 对指定 Windows 可执行文件执行离线 Authenticode 签名完整性校验
pub fn verify_authenticode_signature(path: &Path) -> SignatureStatus {
    let wide_path = to_wide_null(path.as_os_str());
    let mut file_info = WinTrustFileInfo {
        cb_struct: std::mem::size_of::<WinTrustFileInfo>() as u32,
        pcwsz_file_path: wide_path.as_ptr(),
        h_file: std::ptr::null_mut(),
        pg_known_subject: std::ptr::null_mut(),
    };

    let mut data = WinTrustData {
        cb_struct: std::mem::size_of::<WinTrustData>() as u32,
        p_policy_callback_data: std::ptr::null_mut(),
        p_sip_client_data: std::ptr::null_mut(),
        dw_ui_choice: WTD_UI_NONE,
        fdw_revocation_checks: WTD_REVOKE_NONE,
        dw_union_choice: WTD_CHOICE_FILE,
        p_file: &mut file_info,
        dw_state_action: WTD_STATEACTION_VERIFY,
        h_wvt_state_data: std::ptr::null_mut(),
        pwsz_url_reference: std::ptr::null(),
        // NOTE: 使用本地缓存避免离线扫描时因联网校验 CRL 卡顿
        dw_prov_flags: WTD_CACHE_ONLY_URL_RETRIEVAL,
        dw_ui_context: 0,
        p_signature_settings: std::ptr::null_mut(),
    };

    let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    let status = unsafe {
        WinVerifyTrust(
            (-1isize) as *mut c_void, // INVALID_HANDLE_VALUE
            &mut action,
            &mut data as *mut _ as *mut c_void,
        )
    };

    // 释放 WinVerifyTrust 分配的内部状态句柄
    data.dw_state_action = WTD_STATEACTION_CLOSE;
    unsafe {
        WinVerifyTrust(
            (-1isize) as *mut c_void,
            &mut action,
            &mut data as *mut _ as *mut c_void,
        );
    }

    match status {
        0 => SignatureStatus::Valid,
        TRUST_E_NOSIGNATURE => SignatureStatus::Unsigned,
        TRUST_E_BAD_DIGEST | TRUST_E_EXPLICIT_DISTRUST | CERT_E_REVOKED => {
            SignatureStatus::TamperedOrDistrusted(status)
        }
        other => SignatureStatus::UntrustedOther(other),
    }
}
