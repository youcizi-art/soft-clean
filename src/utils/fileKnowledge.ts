export type FileAdviceLevel = 'safe' | 'caution' | 'danger'

/** i18n key under `fileKnowledge.*` */
export type FileKnowledgeId =
  | 'hiberfil'
  | 'pagefile'
  | 'dump'
  | 'vhdx'
  | 'vmdk'
  | 'aiModel'
  | 'iso'
  | 'archive'
  | 'game'
  | 'media'
  | 'database'
  | 'generic'

export interface FileKnowledgeRef {
  id: FileKnowledgeId
  level: FileAdviceLevel
}

/**
 * Identify common large files by name/path/extension.
 * Returns a knowledge id for i18n lookup (`fileKnowledge.<id>.*`).
 */
export function identifyBigFile(fullPath: string): FileKnowledgeRef {
  const lower = fullPath.toLowerCase()
  const fileName = lower.split(/[\\/]/).pop() || lower
  const ext = fileName.includes('.') ? `.${fileName.split('.').pop()}` : ''

  // 系统关键镜像文件
  if (fileName === 'hiberfil.sys') {
    return { id: 'hiberfil', level: 'danger' }
  }
  if (fileName === 'pagefile.sys' || fileName === 'swapfile.sys') {
    return { id: 'pagefile', level: 'danger' }
  }
  if (fileName === 'memory.dmp' || ext === '.dmp') {
    return { id: 'dump', level: 'safe' }
  }

  // 容器与虚拟磁盘
  if (fileName === 'ext4.vhdx' || ext === '.vhdx' || ext === '.vhd') {
    return { id: 'vhdx', level: 'danger' }
  }
  if (ext === '.vmdk' || ext === '.vdi' || ext === '.qcow2') {
    return { id: 'vmdk', level: 'caution' }
  }

  // AI 模型权重
  if (
    ['.gguf', '.safetensors', '.ckpt', '.pt', '.pth', '.onnx'].includes(ext) ||
    lower.includes('.ollama') ||
    lower.includes('huggingface')
  ) {
    return { id: 'aiModel', level: 'caution' }
  }

  // 安装包与镜像
  if (['.iso', '.img', '.dmg'].includes(ext)) {
    return { id: 'iso', level: 'safe' }
  }
  if (['.exe', '.msi', '.msix', '.zip', '.rar', '.7z', '.tar', '.gz'].includes(ext)) {
    return { id: 'archive', level: 'safe' }
  }

  // 游戏资源
  if (['.pak', '.vpk', '.bik', '.bk2', '.rpf', '.ucas'].includes(ext) || lower.includes('steamapps')) {
    return { id: 'game', level: 'danger' }
  }

  // 音视频素材
  if (['.mp4', '.mkv', '.mov', '.avi', '.flv', '.wav', '.flac'].includes(ext)) {
    return { id: 'media', level: 'caution' }
  }

  // 数据库与备份
  if (['.sqlite', '.sqlite3', '.db', '.ldb', '.bak'].includes(ext)) {
    return { id: 'database', level: 'caution' }
  }

  return { id: 'generic', level: 'caution' }
}
