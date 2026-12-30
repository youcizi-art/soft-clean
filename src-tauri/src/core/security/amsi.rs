//! Windows 原生 AMSI（Antimalware Scan Interface）内存脚本扫描封装
//!
//! 零额外体积，直接调用系统 `amsi.dll` 将脚本字符串送入本机已注册反恶意软件引擎扫描。

use std::ffi::c_void;

use crate::core::safe_fs::to_wide_null;

const AMSI_RESULT_DETECTED: u32 = 32768;

#[link(name = "amsi")]
extern "system" {
    fn AmsiInitialize(app_name: *const u16, amsi_context: *mut *mut c_void) -> i32;
    fn AmsiUninitialize(amsi_context: *mut c_void);
    fn AmsiOpenSession(amsi_context: *mut c_void, amsi_session: *mut *mut c_void) -> i32;
    fn AmsiCloseSession(amsi_context: *mut c_void, amsi_session: *mut c_void);
    fn AmsiScanString(
        amsi_context: *mut c_void,
        string: *const u16,
        content_name: *const u16,
        amsi_session: *mut c_void,
        result: *mut u32,
    ) -> i32;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AmsiVerdict {
    Clean,
    Malicious(u32),
    Unavailable,
}

/// 使用 Windows 原生 AMSI 扫描脚本文本内容（毫秒级，不落盘、不删文件）
pub fn scan_script_with_amsi(content_name: &str, script_text: &str) -> AmsiVerdict {
    if script_text.is_empty() {
        return AmsiVerdict::Clean;
    }
    let app_w = to_wide_null("CizhenyuClean");
    let name_w = to_wide_null(content_name);
    let content_w = to_wide_null(script_text);

    let mut ctx: *mut c_void = std::ptr::null_mut();
    let hr_init = unsafe { AmsiInitialize(app_w.as_ptr(), &mut ctx) };
    if hr_init < 0 || ctx.is_null() {
        return AmsiVerdict::Unavailable;
    }

    let mut session: *mut c_void = std::ptr::null_mut();
    let hr_sess = unsafe { AmsiOpenSession(ctx, &mut session) };
    if hr_sess < 0 {
        unsafe { AmsiUninitialize(ctx) };
        return AmsiVerdict::Unavailable;
    }

    let mut result: u32 = 0;
    let hr_scan = unsafe {
        AmsiScanString(
            ctx,
            content_w.as_ptr(),
            name_w.as_ptr(),
            session,
            &mut result,
        )
    };

    unsafe {
        AmsiCloseSession(ctx, session);
        AmsiUninitialize(ctx);
    }

    if hr_scan < 0 {
        return AmsiVerdict::Unavailable;
    }
    if result >= AMSI_RESULT_DETECTED {
        AmsiVerdict::Malicious(result)
    } else {
        AmsiVerdict::Clean
    }
}
