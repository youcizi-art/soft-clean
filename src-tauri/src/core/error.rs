use serde::Serialize;
use thiserror::Error;

/// CizhenyuClean 统一错误类型
#[derive(Debug, Error)]
pub enum RoomError {
    #[error("路径不存在: {0}")]
    NotFound(String),

    #[error("拒绝操作受保护路径: {0}")]
    ProtectedPath(String),

    #[error("目标不是重解析点（连接/目录联接），拒绝移除: {0}")]
    NotAReparsePoint(String),

    #[error("路径或其父目录已是连接，禁止嵌套操作: {0}")]
    AlreadyReparsePoint(String),

    #[error("目录内部包含子连接，为防止数据误复制已中止: {0}")]
    ContainsChildReparsePoint(String),

    #[error("需要管理员权限或开启 Windows 开发者模式")]
    ElevationRequired,

    #[error("目标路径非法: {0}")]
    InvalidTarget(String),

    #[error("目标盘剩余空间不足（需要 {needed} 字节，可用 {available} 字节）")]
    InsufficientSpace { needed: u64, available: u64 },

    #[error("校验失败: {0}")]
    VerificationFailed(String),

    #[error("目录被进程占用，请关闭相关程序后重试")]
    InUse(Vec<String>),

    #[error("操作已取消")]
    Cancelled,

    #[error("台账记录不存在: {0}")]
    RecordNotFound(String),

    #[error("Windows API 调用失败 ({context}): code={code}")]
    Win32 { context: &'static str, code: u32 },

    #[error("IO 错误: {0}")]
    Io(#[from] std::io::Error),

    #[error("JSON 序列化错误: {0}")]
    Json(#[from] serde_json::Error),
}

impl Serialize for RoomError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type RoomResult<T> = Result<T, RoomError>;
