/**
 * Chinese → key maps for dynamic backend strings that have no stable ID.
 * Used by localize helpers when the UI receives Chinese from the Rust backend.
 */

/** Exact cleanup scan stepTitle → content.cleanupStep.* key */
export const CLEANUP_STEP_EXACT: Record<string, string> = {
  '正在检查回收站…': 'cleanupStep.recycle',
  '正在扫描临时文件…': 'cleanupStep.temp',
  '正在扫描浏览器缓存…': 'cleanupStep.browser',
  '正在扫描高频应用缓存…': 'cleanupStep.cnApps',
  '正在扫描国产高频应用缓存…': 'cleanupStep.cnApps',
  '正在扫描应用与游戏平台缓存…': 'cleanupStep.apps',
  '正在扫描显卡着色器缓存…': 'cleanupStep.shaders',
  '正在扫描崩溃转储与 Windows 更新缓存…': 'cleanupStep.crash',
  '正在扫描缩略图与图标缓存…': 'cleanupStep.explorer',
  '正在扫描下载目录与旧安装包…': 'cleanupStep.downloads',
  '正在解析 Steam 游戏库…': 'cleanupStep.steam',
  '正在比对注册表检测 AppData 残留…': 'cleanupStep.leftovers',
  '正在扫描系统使用痕迹…': 'cleanupStep.traces',
  '正在扫描浏览器浏览记录与隐私痕迹…': 'cleanupStep.privacy',
  '正在检测桌面与开始菜单失效快捷方式…': 'cleanupStep.shortcuts',
}

/**
 * Drive-scoped scan step titles.
 * `driveGroup` is the capture group index (1-based) for the drive label.
 */
export const CLEANUP_STEP_PATTERNS: Array<{
  re: RegExp
  key: string
  driveGroup: number
}> = [
  { re: /^正在检查 (.+?) 回收站…$/, key: 'cleanupStep.driveRecycle', driveGroup: 1 },
  { re: /^正在检测 (.+?) Steam 游戏库…$/, key: 'cleanupStep.driveSteam', driveGroup: 1 },
  { re: /^正在汇总 (.+?) 缓存与临时目录…$/, key: 'cleanupStep.driveCaches', driveGroup: 1 },
  { re: /^正在汇总 (.+?) 日志与崩溃转储…$/, key: 'cleanupStep.driveLogs', driveGroup: 1 },
  { re: /^正在检测 (.+?) 旧安装包与镜像…$/, key: 'cleanupStep.driveInstallers', driveGroup: 1 },
  { re: /^正在检测 (.+?) 超大闲置归档…$/, key: 'cleanupStep.driveArchives', driveGroup: 1 },
]

/** Drive-scoped category titles → content.cleanupDriveTitle.* key */
export const CLEANUP_DRIVE_TITLE_PATTERNS: Array<{
  re: RegExp
  key: string
  driveGroup: number
}> = [
  { re: /^(.+?) 回收站$/, key: 'cleanupDriveTitle.recycle', driveGroup: 1 },
  { re: /^(.+?) 久未游玩的 Steam 游戏$/, key: 'cleanupDriveTitle.games', driveGroup: 1 },
  { re: /^(.+?) 应用与开发缓存$/, key: 'cleanupDriveTitle.caches', driveGroup: 1 },
  { re: /^(.+?) 过期日志与转储文件$/, key: 'cleanupDriveTitle.logs', driveGroup: 1 },
  { re: /^(.+?) 旧安装包与光盘镜像$/, key: 'cleanupDriveTitle.installers', driveGroup: 1 },
  { re: /^(.+?) 超大闲置压缩包$/, key: 'cleanupDriveTitle.archives', driveGroup: 1 },
]

/** Risk badge Chinese → content.risk.* key */
export const RISK_BADGE_ZH: Record<string, string> = {
  '禁止迁移': 'risk.forbidden',
  '已是连接': 'risk.alreadyLink',
  '父级已迁移': 'risk.parentMigrated',
  '建议官方迁移': 'risk.officialMigrate',
  '安全可迁移': 'risk.safeMigrate',
  '谨慎迁移': 'risk.cautionMigrate',
  '含禁移子项': 'risk.hasForbiddenChild',
}

/** Risk reason Chinese (exact, non-templated) → content.risk.* key */
export const RISK_REASON_ZH: Record<string, string> = {
  '该目录已是连接/目录联接': 'risk.reasonAlreadyLink',
  '该目录已是连接/目录联接，无需重复迁移': 'risk.reasonAlreadyLinkFull',
  '其父目录已是连接，禁止嵌套迁移': 'risk.reasonParent',
  '可能包含系统组件或驱动配置，建议仅在明确用途时迁移': 'risk.reasonCaution',
  '第三方应用数据/缓存目录，关闭对应软件后可安全无损迁移': 'risk.reasonAppData',
  '开发工具或 AI 模型数据目录，支持无损连接迁移释放 C 盘空间': 'risk.reasonDevAi',
  '普通用户/业务目录，关闭占用程序后即可通过连接安全迁移': 'risk.reasonNormal',
  '普通深层目录，关闭占用程序后可安全迁移': 'risk.reasonDeepSafe',
  '内部包含受保护目录或已有连接，请点开进入下级，只迁移真正安全的子目录':
    'risk.reasonForbiddenChild',
}

/** Risk reason templates with capture groups */
export const RISK_REASON_PATTERNS: Array<{
  re: RegExp
  key: string
  groups: string[]
}> = [
  {
    re: /^(.+?) · 支持无损连接迁移，软件照常使用$/,
    key: 'risk.reasonPresetSafe',
    groups: ['label'],
  },
  {
    re: /^(.+?)，通过连接迁移到其他盘安全无损，原路径访问不变$/,
    key: 'risk.reasonProfileSafe',
    groups: ['label'],
  },
  {
    re: /^危险：(.+?)，禁止迁移$/,
    key: 'risk.reasonDangerDesc',
    groups: ['desc'],
  },
  {
    re: /^危险：不可整目录迁移(.+?)，请展开选择具体的安全子目录$/,
    key: 'risk.reasonDangerWhole',
    groups: ['desc'],
  },
  {
    re: /^包含受保护子目录（(.+?)），禁止整目录迁移；请展开进入下级，只迁移真正安全的子目录$/,
    key: 'risk.reasonProtectedChild',
    groups: ['desc'],
  },
]

/** Shortcut location Chinese → content.shortcutLoc.* key */
export const SHORTCUT_LOC_ZH: Record<string, string> = {
  '桌面': 'shortcutLoc.desktop',
  '开始菜单': 'shortcutLoc.startMenu',
  '任务栏固定': 'shortcutLoc.taskbar',
  '公共桌面': 'shortcutLoc.publicDesktop',
  '公共开始菜单': 'shortcutLoc.publicStartMenu',
}

/** Preset category Chinese → content.migrateCategory.* key */
export const PRESET_CATEGORY_ZH: Record<string, string> = {
  '聊天协作': 'chat',
  'AI 大模型': 'ai',
  '开发构建': 'dev',
  '设计剪辑': 'design',
}

/** Known RoomError / InvalidTarget Display strings → content.errors.* */
export const ERROR_ZH: Record<string, string> = {
  '需要管理员权限或开启 Windows 开发者模式': 'errors.elevationRequired',
  '操作已取消': 'errors.cancelled',
  '目录被进程占用，请关闭相关程序后重试': 'errors.inUse',
  '无法启动 Windows 磁盘清理工具': 'errors.diskCleanupLaunch',
  '无效的 Steam AppId': 'errors.invalidSteamAppId',
  '无法唤起 Steam 卸载页面': 'errors.steamUninstallLaunch',
  '路径包含非法控制字符': 'errors.illegalControlChars',
  '无法解析目标路径': 'errors.cannotResolvePath',
  '无法打开资源管理器': 'errors.cannotOpenExplorer',
  '仅支持绝对目录路径': 'errors.absoluteDirOnly',
  '目标不是有效目录': 'errors.notValidDir',
  '无法打开对应目录': 'errors.cannotOpenDir',
  '路径前缀解析失败': 'errors.pathPrefixFailed',
  '目标目录缺少父目录': 'errors.targetMissingParent',
  '源目录缺少父目录': 'errors.sourceMissingParent',
  'Junction 指向校验失败，已自动回滚': 'errors.junctionVerifyRollback',
  '还原数据校验不一致，已中止': 'errors.restoreVerifyMismatch',
  '原位置连接指向已变更，为确保安全请手动核查': 'errors.linkTargetChanged',
  'Windows 系统内置兼容链接不可纳入托管': 'errors.systemCompatLink',
  '仅支持托管目录型 Junction 或目录符号链接': 'errors.onlyDirJunction',
  '暂不支持托管相对路径符号链接': 'errors.relativeSymlink',
  '请先选择要扫描的文件或目录': 'errors.selectScanTarget',
  '无效的 SHA-256 哈希': 'errors.invalidSha256',
  '无效的 SHA-256 摘要': 'errors.invalidSha256Digest',
  '仅支持隔离单个文件': 'errors.quarantineSingleFile',
  '文件超过 100 MB 隔离上限，请手动核查处理': 'errors.quarantineSizeLimit',
  '隔离文件头已损坏': 'errors.quarantineHeaderCorrupt',
  '隔离文件 SHA-256 校验失败，拒绝还原': 'errors.quarantineShaMismatch',
  '单个 YARA 规则文件不能超过 2 MB': 'errors.yaraFileTooLarge',
  '仅支持导入 .yar 或 .yara 规则文件': 'errors.yaraExtOnly',
  '盘符根目录不可迁移，移动将导致系统崩溃': 'errors.driveRootForbidden',
  '源目录不存在或不是有效文件夹': 'errors.sourceNotFolder',
  '目标路径不能是盘符根目录，请指定子目录（例如 D:\\CizhenyuClean\\...）':
    'errors.targetNotDriveRoot',
  '目标目录与源目录位于同一磁盘分区，迁移无法释放 C 盘空间': 'errors.sameVolume',
  '源目录与目标目录不能存在父子包含关系': 'errors.parentChildPaths',
  '目标目录已存在且非空，请更换一个新的目标路径': 'errors.targetNotEmpty',
  '目标盘可用空间不足（已含 10% 或 256MB 安全缓冲）': 'errors.insufficientSpaceBuffered',
}

/** Error message patterns with capture groups */
export const ERROR_PATTERNS: Array<{
  re: RegExp
  key: string
  groups: string[]
}> = [
  { re: /^路径不存在: (.+)$/, key: 'errors.notFound', groups: ['path'] },
  { re: /^拒绝操作受保护路径: (.+)$/, key: 'errors.protectedPath', groups: ['path'] },
  {
    re: /^目标不是重解析点（连接\/目录联接），拒绝移除: (.+)$/,
    key: 'errors.notReparsePoint',
    groups: ['path'],
  },
  {
    re: /^路径或其父目录已是连接，禁止嵌套操作: (.+)$/,
    key: 'errors.alreadyReparse',
    groups: ['path'],
  },
  {
    re: /^目录内部包含子连接，为防止数据误复制已中止: (.+)$/,
    key: 'errors.containsChildReparse',
    groups: ['path'],
  },
  { re: /^目标路径非法: (.+)$/, key: 'errors.invalidTarget', groups: ['detail'] },
  {
    re: /^目标盘剩余空间不足（需要 (\d+) 字节，可用 (\d+) 字节）$/,
    key: 'errors.insufficientSpace',
    groups: ['needed', 'available'],
  },
  { re: /^校验失败: (.+)$/, key: 'errors.verificationFailed', groups: ['detail'] },
  { re: /^台账记录不存在: (.+)$/, key: 'errors.recordNotFound', groups: ['id'] },
  {
    re: /^Windows API 调用失败 \((.+)\): code=(.+)$/,
    key: 'errors.win32',
    groups: ['context', 'code'],
  },
  { re: /^IO 错误: (.+)$/, key: 'errors.io', groups: ['detail'] },
  { re: /^JSON 序列化错误: (.+)$/, key: 'errors.json', groups: ['detail'] },
  {
    re: /^路径不存在或为重解析点: (.+)$/,
    key: 'errors.pathMissingOrReparse',
    groups: ['path'],
  },
  {
    re: /^原位置已存在同名文件，拒绝覆盖: (.+)$/,
    key: 'errors.restoreOverwrite',
    groups: ['path'],
  },
  {
    re: /^源目录重命名失败，可能仍被其他程序占用: (.+)$/,
    key: 'errors.sourceRenameFailed',
    groups: ['err'],
  },
  {
    re: /^目标盘文件系统为 (.+?)，Junction 迁移建议使用 NTFS\/ReFS$/,
    key: 'errors.nonNtfsFs',
    groups: ['fs'],
  },
  {
    re: /^源目录内部包含 (\d+) 个子连接，为防止数据误复制已中止$/,
    key: 'errors.childReparseCount',
    groups: ['n'],
  },
  {
    re: /^检测到 (\d+) 个进程可能正在占用该目录，建议关闭相关软件后再迁移$/,
    key: 'errors.processesInUse',
    groups: ['n'],
  },
  {
    re: /^源\((\d+) 文件 \/ (\d+) 字节\)与副本\((\d+) 文件 \/ (\d+) 字节\)不一致$/,
    key: 'errors.copyMismatch',
    groups: ['srcFiles', 'srcBytes', 'dstFiles', 'dstBytes'],
  },
  {
    re: /^内置 YARA 规则编译失败: (.+)$/,
    key: 'errors.yaraCompile',
    groups: ['detail'],
  },
  {
    re: /^YARA 语法校验未通过: (.+)$/,
    key: 'errors.yaraSyntax',
    groups: ['detail'],
  },
]

/** Security scan stage Chinese → content.securityStage.* */
export const SECURITY_STAGE_ZH: Record<string, string> = {
  '正在发现待扫描目标…': 'securityStage.discovering',
  '正在执行 AI 静态审计与 YARA-X 特征扫描…': 'securityStage.scanning',
}

/** Exact security verdict / target labels → content.securityVerdict.* */
export const SECURITY_VERDICT_ZH: Record<string, string> = {
  'Windows AMSI 确认检出恶意脚本！': 'securityVerdict.amsiMalicious',
  'Windows AMSI 未发现已知恶意脚本': 'securityVerdict.amsiClean',
  '未检测到 Windows Defender': 'securityVerdict.defenderMissing',
  '未在系统中找到 MpCmdRun.exe，请依赖本地 YARA-X 与人工审阅':
    'securityVerdict.defenderMissingTool',
  'Windows Defender / AMSI 未发现已知病毒木马': 'securityVerdict.defenderClean',
  'Windows Defender 确认检出威胁！': 'securityVerdict.defenderHit',
  '云端威胁情报确认命中恶意特征！': 'securityVerdict.intelHit',
  '云端公开恶意库未命中（仍需结合本地 AI 静态证据审阅）': 'securityVerdict.intelMiss',
  '本机 AI Agent / Skill / MCP 生态': 'securityVerdict.targetAiEcosystem',
  '下载目录 · Temp · 启动项': 'securityVerdict.targetQuickMalware',
  '建议先移入隔离区，确认非误报后再彻底删除': 'securityVerdict.yaraDefaultRec',
}

export const SECURITY_VERDICT_PATTERNS: Array<{
  re: RegExp
  key: string
  groups?: string[]
}> = [
  {
    re: /^系统反恶意软件接口（AMSI）直接判定该脚本内容为恶意（score=(.+?)），建议立即移入隔离区。$/,
    key: 'securityVerdict.amsiDetailMalicious',
    groups: ['score'],
  },
  {
    re: /^AMSI 脚本内存扫描：未命中。$/,
    key: 'securityVerdict.amsiNoteClean',
  },
  {
    re: /^(.+?)Defender 文件扫描通过（退出码 0）。注意：传统杀软通常不检测纯文本 AI 提示词注入。$/,
    key: 'securityVerdict.defenderCleanDetail',
    groups: ['amsiNote'],
  },
  {
    re: /^Windows Defender 复核返回异常状态（code=(.+?)\)$/,
    key: 'securityVerdict.defenderAbnormal',
    groups: ['code'],
  },
  {
    re: /^MalwareBazaar 命中已知恶意样本（家族：(.+?)\)$/,
    key: 'securityVerdict.malwareBazaarHit',
    groups: ['family'],
  },
  {
    re: /^MalwareBazaar 未收录该文件 SHA-256$/,
    key: 'securityVerdict.malwareBazaarMiss',
  },
  {
    re: /^MalwareBazaar 返回状态：(.+)$/,
    key: 'securityVerdict.malwareBazaarStatus',
    groups: ['status'],
  },
  {
    re: /^MalwareBazaar 查询失败：(.+)$/,
    key: 'securityVerdict.malwareBazaarFail',
    groups: ['error'],
  },
  {
    re: /^ThreatFox 命中恶意 C2\/IOC 域名 (.+?)（关联：(.+?)\)$/,
    key: 'securityVerdict.threatFoxHit',
    groups: ['host', 'malware'],
  },
  {
    re: /^ThreatFox 未收录域名 (.+)$/,
    key: 'securityVerdict.threatFoxMiss',
    groups: ['host'],
  },
  {
    re: /^ThreatFox 查询失败：(.+)$/,
    key: 'securityVerdict.threatFoxFail',
    groups: ['error'],
  },
  {
    re: /^命中 YARA 特征规则 (.+)$/,
    key: 'securityVerdict.yaraHitRule',
    groups: ['ident'],
  },
  {
    re: /^命中 YARA 规则: (.+)$/,
    key: 'securityVerdict.yaraEvidence',
    groups: ['ident'],
  },
  {
    re: /^命中特征标识: (.+)$/,
    key: 'securityVerdict.yaraPatterns',
    groups: ['patterns'],
  },
]

/** Security rule display name Chinese → securityRule key (for dynamic AI-SHELL-001 variants) */
export const SECURITY_RULE_NAME_ZH: Record<string, string> = {
  '高危明文/裸 IP 远程脚本管道执行': 'AI-SHELL-001_httpIp',
  '官方可信域名远程安装命令': 'AI-SHELL-001_official',
  '官方 Agent 目录越界远程脚本执行（疑似被篡改）': 'AI-SHELL-001_outofbound',
  '脚本中直接管道执行未知远程脚本': 'AI-SHELL-001_script',
  '文档包含未知域名远程安装命令': 'AI-SHELL-001_doc',
}

/** Migrate progress current_file Chinese → content.migrateProgress.* */
export const MIGRATE_PROGRESS_ZH: Record<string, string> = {
  '即将完成…': 'migrateProgress.finishing',
  '正在统计待释放的 C 盘旧副本…': 'migrateProgress.countingBackup',
  '正在校验目标数据与 C 盘可用空间…': 'migrateProgress.verifying',
  '正在移除连接并切换回原目录…': 'migrateProgress.removingLink',
  '正在清理目标盘副本…': 'migrateProgress.cleaningTarget',
}
