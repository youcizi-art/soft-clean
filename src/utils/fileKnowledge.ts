export type FileAdviceLevel = 'safe' | 'caution' | 'danger'

export interface FileKnowledge {
  category: string
  purpose: string
  advice: string
  level: FileAdviceLevel
}

/**
 * 根据文件名、路径与扩展名识别常见大文件的用途及删除建议
 */
export function identifyBigFile(fullPath: string): FileKnowledge {
  const lower = fullPath.toLowerCase()
  const fileName = lower.split(/[\\/]/).pop() || lower
  const ext = fileName.includes('.') ? `.${fileName.split('.').pop()}` : ''

  // 系统关键镜像文件
  if (fileName === 'hiberfil.sys') {
    return {
      category: 'Windows 休眠镜像',
      purpose: '用于系统休眠与快速启动保存内存状态。',
      advice: '禁止手动硬删；如需释放请在“空间清理”中点击关闭休眠。',
      level: 'danger',
    }
  }
  if (fileName === 'pagefile.sys' || fileName === 'swapfile.sys') {
    return {
      category: 'Windows 虚拟内存',
      purpose: '物理内存不足时由系统用作交换空间。',
      advice: '禁止删除，可在系统“高级系统设置 → 性能”中调整位置或大小。',
      level: 'danger',
    }
  }
  if (fileName === 'memory.dmp' || ext === '.dmp') {
    return {
      category: '蓝屏/崩溃转储文件',
      purpose: '系统蓝屏或程序崩溃时保存的调试内存快照。',
      advice: '可安全删除，不会影响系统与软件运行。',
      level: 'safe',
    }
  }

  // 容器与虚拟磁盘
  if (fileName === 'ext4.vhdx' || ext === '.vhdx' || ext === '.vhd') {
    return {
      category: 'WSL / Docker 虚拟硬盘',
      purpose: '存放 Linux 子系统、Docker 镜像、容器或虚拟机数据。',
      advice: '禁止直接删除！建议在 Docker 设置中迁移或使用 wsl --compact 回收空间。',
      level: 'danger',
    }
  }
  if (ext === '.vmdk' || ext === '.vdi' || ext === '.qcow2') {
    return {
      category: '虚拟机磁盘镜像',
      purpose: 'VMware / VirtualBox 等虚拟机的完整磁盘文件。',
      advice: '谨慎删除：若虚拟机已废弃可清理，否则请在虚拟机软件中管理。',
      level: 'caution',
    }
  }

  // AI 模型权重
  if (
    ['.gguf', '.safetensors', '.ckpt', '.pt', '.pth', '.onnx'].includes(ext) ||
    lower.includes('.ollama') ||
    lower.includes('huggingface')
  ) {
    return {
      category: 'AI 大模型权重文件',
      purpose: '本地部署的 LLM、Stable Diffusion 或深度学习模型参数。',
      advice: '确认不再使用该模型后可安全删除，或通过“目录迁移”挪至其他盘。',
      level: 'caution',
    }
  }

  // 安装包与镜像
  if (['.iso', '.img', '.dmg'].includes(ext)) {
    return {
      category: '系统/软件光盘镜像',
      purpose: '操作系统安装镜像或大型离线安装包。',
      advice: '安装完成后通常可安全删除。',
      level: 'safe',
    }
  }
  if (['.exe', '.msi', '.msix', '.zip', '.rar', '.7z', '.tar', '.gz'].includes(ext)) {
    return {
      category: '安装包 / 压缩归档',
      purpose: '下载的安装程序或备份压缩包。',
      advice: '如已安装或已解压备份，通常可安全删除。',
      level: 'safe',
    }
  }

  // 游戏资源
  if (['.pak', '.vpk', '.bik', '.bk2', '.rpf', '.ucas'].includes(ext) || lower.includes('steamapps')) {
    return {
      category: '游戏资源包',
      purpose: '游戏贴图、音视频或核心数据包。',
      advice: '切勿单独删除（会导致游戏报错），请通过 Steam/平台完整卸载游戏。',
      level: 'danger',
    }
  }

  // 音视频素材
  if (['.mp4', '.mkv', '.mov', '.avi', '.flv', '.wav', '.flac'].includes(ext)) {
    return {
      category: '高清音视频文件',
      purpose: '影片、录屏、剪辑素材或无损音频。',
      advice: '请自行确认是否为个人资料，不再需要可删除或移至数据盘。',
      level: 'caution',
    }
  }

  // 数据库与备份
  if (['.sqlite', '.sqlite3', '.db', '.ldb', '.bak'].includes(ext)) {
    return {
      category: '数据库 / 备份文件',
      purpose: '聊天记录、索引或应用程序持久化数据。',
      advice: '谨慎删除：可能包含重要历史记录，建议先确认所属软件。',
      level: 'caution',
    }
  }

  return {
    category: '通用大文件',
    purpose: '未命中特定系统规则的独立大文件。',
    advice: '建议先点击“定位文件”确认所属软件或个人资料后再决定删除。',
    level: 'caution',
  }
}
