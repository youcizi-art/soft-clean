//! 安全清理执行器（基于句柄校验删除 + 支持移入回收站 + 保护已迁移连接）

use std::path::Path;
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};
use walkdir::WalkDir;
use windows_sys::Win32::UI::Shell::{
    SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND,
};

use crate::core::platform::send_to_recycle_bin;
use crate::core::registry::protected_migrated_sources;
use crate::core::safe_fs::{
    guard_cleanup_path, is_reparse_point, safe_delete_within, to_wide_null, trim_trailing_sep,
    trusted_path,
};
use crate::core::scanner::{normalize_drive_root, query_recycle_bin, CleanAction, CleanupItem};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanJob {
    pub category_id: String,
    pub action: CleanAction,
    pub items: Vec<CleanupItem>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanResult {
    pub freed_bytes: u64,
    pub recycled_bytes: u64,
    pub skipped_bytes: u64,
    pub deleted_files: u64,
}

/// 删除单个文件或目录内容（保留根目录本身），绝不跟随重解析点
fn delete_path_safe(path: &Path, min_age: Option<Duration>) -> (u64, u64) {
    if guard_cleanup_path(path).is_err() {
        return (0, 0);
    }
    let Some(root) = trusted_path(path) else {
        return (0, 0);
    };
    if guard_cleanup_path(&root).is_err() {
        return (0, 0);
    }

    let cutoff = min_age.and_then(|age| SystemTime::now().checked_sub(age));

    if root.is_file() {
        let Ok(meta) = std::fs::metadata(&root) else {
            return (0, 0);
        };
        if let Some(c) = cutoff {
            if let Ok(mtime) = meta.modified() {
                if mtime > c {
                    return (0, 0);
                }
            }
        }
        let len = meta.len();
        return if safe_delete_within(&root, &root) {
            (len, 1)
        } else {
            (0, 0)
        };
    }

    let mut freed = 0u64;
    let mut deleted_files = 0u64;
    let mut dirs_to_tidy = Vec::new();

    let mut it = WalkDir::new(&root).follow_links(false).into_iter();
    while let Some(res) = it.next() {
        let Ok(entry) = res else {
            continue;
        };
        if entry.depth() == 0 {
            continue;
        }
        let p = entry.path();
        if entry.file_type().is_dir() {
            if entry.file_name().to_string_lossy().eq_ignore_ascii_case(".net") {
                it.skip_current_dir();
                continue;
            }
            if is_reparse_point(p) {
                it.skip_current_dir();
                continue;
            }
            dirs_to_tidy.push(p.to_path_buf());
            continue;
        }
        if is_reparse_point(p) {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if let Some(c) = cutoff {
            if let Ok(mtime) = meta.modified() {
                if mtime > c {
                    continue;
                }
            }
        }
        let len = meta.len();
        if safe_delete_within(p, &root) {
            freed = freed.saturating_add(len);
            deleted_files = deleted_files.saturating_add(1);
        }
    }

    // 自底向上清理已变空的子目录（绝不删除 root 自身）
    dirs_to_tidy.sort_by(|a, b| b.components().count().cmp(&a.components().count()));
    for dir in dirs_to_tidy {
        let _ = std::fs::remove_dir(&dir);
    }

    (freed, deleted_files)
}

/// 将需确认项安全移入 Windows 回收站
fn recycle_path_safe(path: &Path) -> bool {
    if guard_cleanup_path(path).is_err() {
        return false;
    }
    let Some(root) = trusted_path(path) else {
        return false;
    };
    if guard_cleanup_path(&root).is_err() {
        return false;
    }
    send_to_recycle_bin(&root)
}

/// 执行清理任务队列
/// - `recycle_review`: 若为 true，将“需确认项”（下载旧安装包/大文件/残留目录）移入回收站，而非永久删除
pub fn run_clean_jobs(mut jobs: Vec<CleanJob>, recycle_review: bool) -> CleanResult {
    // 若开启移入回收站，必须先清空回收站，防止刚刚移入的确认项被本次清空顺手删掉
    if recycle_review {
        jobs.sort_by_key(|j| if j.action == CleanAction::EmptyRecycleBin { 0 } else { 1 });
    }

    let protected = protected_migrated_sources();
    let mut freed_bytes = 0u64;
    let mut recycled_bytes = 0u64;
    let mut skipped_bytes = 0u64;
    let mut deleted_files = 0u64;

    for job in jobs {
        match job.action {
            CleanAction::EmptyRecycleBin => {
                let expected: u64 = job.items.iter().map(|i| i.size_bytes).sum();
                let target_drive = job
                    .items
                    .first()
                    .and_then(|i| i.paths.first())
                    .and_then(|p| normalize_drive_root(Some(p.as_str())));
                let (before, _) = query_recycle_bin(target_drive.as_deref());
                let wide_drive = target_drive.as_deref().map(to_wide_null);
                let root_ptr = wide_drive.as_ref().map_or(std::ptr::null(), |w| w.as_ptr());
                unsafe {
                    SHEmptyRecycleBinW(
                        std::ptr::null_mut(),
                        root_ptr,
                        SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND,
                    );
                }
                let (after, _) = query_recycle_bin(target_drive.as_deref());
                let got = before.saturating_sub(after);
                freed_bytes = freed_bytes.saturating_add(got);
                skipped_bytes = skipped_bytes.saturating_add(expected.saturating_sub(got));
            }
            CleanAction::Delete => {
                let is_review_category = matches!(
                    job.category_id.as_str(),
                    "installers"
                        | "downloads"
                        | "leftovers"
                        | "broken_shortcuts"
                        | "drive_installers"
                        | "drive_big_archives"
                );
                let use_recycle = recycle_review && is_review_category;

                for item in job.items {
                    let min_age = item.min_age_hours.map(|h| Duration::from_secs(h * 3600));
                    let mut got = 0u64;
                    let multi_path = item.paths.len() > 1;
                    for raw_path in &item.paths {
                        let norm = trim_trailing_sep(raw_path).to_lowercase();
                        if protected.contains(&norm) {
                            continue;
                        }
                        let path = Path::new(raw_path);
                        if use_recycle {
                            let (path_bytes, path_files) = if multi_path {
                                std::fs::metadata(path)
                                    .map(|m| (m.len(), 1u64))
                                    .unwrap_or((0, 1))
                            } else {
                                (item.size_bytes, item.file_count)
                            };
                            if recycle_path_safe(path) {
                                got = got.saturating_add(path_bytes);
                                recycled_bytes = recycled_bytes.saturating_add(path_bytes);
                                deleted_files = deleted_files.saturating_add(path_files);
                            }
                        } else {
                            let (b, f) = delete_path_safe(path, min_age);
                            got = got.saturating_add(b);
                            freed_bytes = freed_bytes.saturating_add(b);
                            deleted_files = deleted_files.saturating_add(f);
                            // 残留软件目录清完内容后尝试移除空外壳目录
                            if item.whole_folder && !is_reparse_point(path) {
                                let _ = std::fs::remove_dir(path);
                            }
                        }
                    }
                    skipped_bytes = skipped_bytes.saturating_add(item.size_bytes.saturating_sub(got));
                }
            }
            CleanAction::ExternalOnly => {}
        }
    }

    CleanResult {
        freed_bytes,
        recycled_bytes,
        skipped_bytes,
        deleted_files,
    }
}
