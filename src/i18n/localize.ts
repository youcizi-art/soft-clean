/**
 * Helpers to localize backend-originated Chinese strings / ID-keyed content.
 * Pages are not wired yet — import these when connecting UI.
 */
import {
  CLEANUP_DRIVE_TITLE_PATTERNS,
  CLEANUP_STEP_EXACT,
  CLEANUP_STEP_PATTERNS,
  ERROR_PATTERNS,
  ERROR_ZH,
  MIGRATE_PROGRESS_ZH,
  PRESET_CATEGORY_ZH,
  RISK_BADGE_ZH,
  RISK_REASON_PATTERNS,
  RISK_REASON_ZH,
  SECURITY_RULE_NAME_ZH,
  SECURITY_STAGE_ZH,
  SECURITY_VERDICT_PATTERNS,
  SECURITY_VERDICT_ZH,
  SHORTCUT_LOC_ZH,
} from './contentKeys'

type Params = Record<string, string | number>
export type TranslateFn = (key: string, params?: Params) => string

/** Try `t(key)`; if missing/unchanged key, return fallback (with optional params). */
export function tFallback(
  t: TranslateFn,
  key: string,
  fallback: string,
  params?: Params,
): string {
  const result = t(key, params)
  if (!result || result === key) {
    if (!params) return fallback
    return fallback.replace(/\{(\w+)\}/g, (_, name: string) => {
      const value = params[name]
      return value === undefined || value === null ? `{${name}}` : String(value)
    })
  }
  return result
}

function matchPatterns(
  text: string,
  patterns: Array<{ re: RegExp; key: string; groups?: string[]; driveGroup?: number }>,
): { key: string; params: Params } | null {
  for (const p of patterns) {
    const m = text.match(p.re)
    if (!m) continue
    const params: Params = {}
    if (p.driveGroup != null) {
      params.drive = m[p.driveGroup] ?? ''
    }
    if (p.groups) {
      p.groups.forEach((name, i) => {
        params[name] = m[i + 1] ?? ''
      })
    }
    return { key: p.key, params }
  }
  return null
}

export interface CleanupCategoryLike {
  id: string
  title: string
  description: string
  note?: string | null
  blocked?: boolean
}

export function localizeCleanupCategory(
  cat: CleanupCategoryLike,
  t: TranslateFn,
): { title: string; description: string; note?: string } {
  const base = `content.cleanupCat.${cat.id}`
  let title = tFallback(t, `${base}.title`, cat.title)
  let description = tFallback(t, `${base}.description`, cat.description)

  // Drive-scoped dynamic titles
  const driveHit = matchPatterns(cat.title, CLEANUP_DRIVE_TITLE_PATTERNS)
  if (driveHit) {
    title = tFallback(t, `content.${driveHit.key}`, cat.title, driveHit.params)
  }

  // Non-admin windows note / admin description variant
  if (cat.id === 'windows' && cat.blocked) {
    description = tFallback(t, `${base}.description`, cat.description)
  } else if (cat.id === 'windows' && !cat.blocked) {
    const adminDesc = t(`${base}.descriptionAdmin`)
    if (adminDesc && adminDesc !== `${base}.descriptionAdmin`) {
      description = adminDesc
    }
  }

  const noteRaw = cat.note ?? ''
  let note: string | undefined
  if (noteRaw) {
    // Try static category note, then running-apps / privacy templates
    const staticNote = t(`${base}.note`)
    if (staticNote && staticNote !== `${base}.note` && staticNote === noteRaw) {
      note = staticNote
    } else if (noteRaw.includes('正在运行，部分被占用')) {
      const names = noteRaw.replace(/ 正在运行，部分被占用的缓存文件可能会被跳过$/, '')
      note = tFallback(t, 'content.cleanupDetail.runningAppsSkip', noteRaw, { names })
    } else if (noteRaw.includes('正在运行，请先关闭浏览器')) {
      const names = noteRaw.replace(
        / 正在运行，请先关闭浏览器再清理浏览记录与 Cookies，否则被占用的记录文件会被跳过。$/,
        '',
      )
      note = tFallback(t, 'content.cleanupDetail.runningBrowsersPrivacy', noteRaw, { names })
    } else if (noteRaw.includes('已自动排除书签')) {
      note = tFallback(t, 'content.cleanupDetail.privacyNoteSafe', noteRaw)
    } else if (noteRaw.includes('需要管理员权限')) {
      note = tFallback(t, 'content.cleanupDetail.adminRequired', noteRaw)
    } else {
      note = noteRaw
    }
  }

  return note ? { title, description, note } : { title, description }
}

export interface CleanupItemLike {
  id: string
  name: string
  detail?: string
  fileCount?: number
}

export function localizeCleanupItem(
  item: CleanupItemLike,
  t: TranslateFn,
): { name: string; detail: string } {
  const base = `content.cleanupItem.${item.id}`
  let name = tFallback(t, `${base}.name`, item.name)
  let detail = item.detail ?? ''

  const staticDetail = t(`${base}.detail`)
  if (staticDetail && staticDetail !== `${base}.detail` && staticDetail) {
    // Prefer ID-keyed detail when backend sent the known Chinese static string
    if (!detail || detail === staticDetail || detail.includes('可通过 Windows 电源')) {
      detail = tFallback(t, `${base}.detail`, detail || staticDetail)
    }
  }

  detail = localizeCleanupDetailTemplate(detail, t)

  // Broken shortcut name: "Display (桌面)"
  const broken = item.name.match(/^(.+) \((桌面|开始菜单|任务栏固定|公共桌面|公共开始菜单)\)$/)
  if (broken) {
    const locKey = SHORTCUT_LOC_ZH[broken[2]]
    const location = locKey
      ? tFallback(t, `content.${locKey}`, broken[2])
      : broken[2]
    name = tFallback(t, 'content.cleanupDetail.brokenShortcutName', item.name, {
      name: broken[1],
      location,
    })
  }

  // Drive recycle item name
  const driveRecycle = item.name.match(/^(.+?) 回收站$/)
  if (driveRecycle && item.id === 'recycle_bin') {
    name = tFallback(t, 'content.cleanupDetail.driveRecycleItem', item.name, {
      drive: driveRecycle[1],
    })
  }

  return { name, detail }
}

function localizeCleanupDetailTemplate(detail: string, t: TranslateFn): string {
  if (!detail) return detail
  const patterns: Array<{ re: RegExp; key: string; groups: string[] }> = [
    { re: /^(\d+) 个文件$/, key: 'content.cleanupDetail.fileCount', groups: ['n'] },
    { re: /^(\d+) 个项目$/, key: 'content.cleanupDetail.itemCount', groups: ['n'] },
    { re: /^(\d+) 个缓存文件$/, key: 'content.cleanupDetail.cacheFileCount', groups: ['n'] },
    { re: /^(\d+) 个过期临时文件$/, key: 'content.cleanupDetail.expiredTempCount', groups: ['n'] },
    { re: /^(\d+) 个过期文件$/, key: 'content.cleanupDetail.expiredFileCount', groups: ['n'] },
    { re: /^上次游玩：(\d+) 天前$/, key: 'content.cleanupDetail.lastPlayed', groups: ['days'] },
    { re: /^从未游玩$/, key: 'content.cleanupDetail.neverPlayed', groups: [] },
    {
      re: /^(\d+) 天前 · 安装包\/镜像$/,
      key: 'content.cleanupDetail.daysAgoInstaller',
      groups: ['days'],
    },
    {
      re: /^(\d+) 天未动 · 大压缩包$/,
      key: 'content.cleanupDetail.daysIdleArchive',
      groups: ['days'],
    },
    { re: /^(\d+) 天前下载$/, key: 'content.cleanupDetail.daysAgoDownload', groups: ['days'] },
    { re: /^(\d+) 天未动$/, key: 'content.cleanupDetail.daysIdle', groups: ['days'] },
    {
      re: /^AppData\\(.+?) · (\d+) 天未改动$/,
      key: 'content.cleanupDetail.leftoverDetail',
      groups: ['parent', 'days'],
    },
    {
      re: /^(\d+) 条历史快捷方式（不删原文件）$/,
      key: 'content.cleanupDetail.recentShortcuts',
      groups: ['n'],
    },
    {
      re: /^(\d+) 个记录文件（保留手动固定项）$/,
      key: 'content.cleanupDetail.jumpListRecords',
      groups: ['n'],
    },
    { re: /^(\d+) 个历史记录文件$/, key: 'content.cleanupDetail.historyFiles', groups: ['n'] },
    { re: /^(\d+) 个站点会话文件$/, key: 'content.cleanupDetail.cookieFiles', groups: ['n'] },
    { re: /^(\d+) 个自动填充文件$/, key: 'content.cleanupDetail.autofillFiles', groups: ['n'] },
    { re: /^目标已失效：(.+)$/, key: 'content.cleanupDetail.brokenTarget', groups: ['target'] },
    { re: /^临时目录 \((.+)\)$/, key: 'content.cleanupDetail.tempDir', groups: ['name'] },
    {
      re: /^可通过 Windows 电源命令安全关闭$/,
      key: 'content.cleanupDetail.hiberfilSafe',
      groups: [],
    },
  ]
  for (const p of patterns) {
    const m = detail.match(p.re)
    if (!m) continue
    const params: Params = {}
    p.groups.forEach((name, i) => {
      params[name] = m[i + 1] ?? ''
    })
    return tFallback(t, p.key, detail, Object.keys(params).length ? params : undefined)
  }
  return detail
}

export function localizeCleanupStep(stepTitle: string, t: TranslateFn): string {
  const exact = CLEANUP_STEP_EXACT[stepTitle]
  if (exact) {
    return tFallback(t, `content.${exact}`, stepTitle)
  }
  const hit = matchPatterns(stepTitle, CLEANUP_STEP_PATTERNS)
  if (hit) {
    return tFallback(t, `content.${hit.key}`, stepTitle, hit.params)
  }
  return stepTitle
}

export interface PresetLike {
  id: string
  category: string
  label: string
  description: string
  tip?: string | null
}

export function localizePreset(
  preset: PresetLike,
  t: TranslateFn,
): { label: string; description: string; tip?: string; category: string } {
  const base = `content.migratePreset.${preset.id}`
  const label = tFallback(t, `${base}.label`, preset.label)
  const description = tFallback(t, `${base}.description`, preset.description)
  const tipRaw = preset.tip ?? ''
  const tip = tipRaw
    ? tFallback(t, `${base}.tip`, tipRaw)
    : undefined

  const catKey = PRESET_CATEGORY_ZH[preset.category]
  const category = catKey
    ? tFallback(t, `content.migrateCategory.${catKey}`, preset.category)
    : preset.category

  return tip ? { label, description, tip, category } : { label, description, category }
}

export interface RiskExtras {
  label?: string
  desc?: string
}

export function localizeRisk(
  badge: string,
  reason: string,
  t: TranslateFn,
  extras?: RiskExtras,
): { badge: string; reason: string } {
  const badgeKey = RISK_BADGE_ZH[badge]
  const localizedBadge = badgeKey
    ? tFallback(t, `content.${badgeKey}`, badge)
    : badge

  let localizedReason = reason
  const exact = RISK_REASON_ZH[reason]
  if (exact) {
    localizedReason = tFallback(t, `content.${exact}`, reason)
  } else {
    const hit = matchPatterns(reason, RISK_REASON_PATTERNS)
    if (hit) {
      localizedReason = tFallback(t, `content.${hit.key}`, reason, {
        ...hit.params,
        ...extras,
      })
    }
  }

  return { badge: localizedBadge, reason: localizedReason }
}

export interface FindingLike {
  ruleId: string
  ruleName: string
  summary: string
  recommendation: string
  evidence?: string
}

export function localizeFinding(
  finding: FindingLike,
  t: TranslateFn,
  params?: Params,
): { ruleName: string; summary: string; recommendation: string } {
  const nameKey = SECURITY_RULE_NAME_ZH[finding.ruleName]
  const ruleKey = nameKey ?? finding.ruleId
  const base = `content.securityRule.${ruleKey}`

  const ruleName = tFallback(t, `${base}.name`, finding.ruleName, params)
  let summary = tFallback(t, `${base}.summary`, finding.summary, params)
  const recommendation = tFallback(t, `${base}.recommendation`, finding.recommendation, params)

  // Multi-signal upgrade suffix
  if (finding.summary.includes('（多维度风险信号叠加升级）')) {
    const core = finding.summary.replace(/（多维度风险信号叠加升级）$/, '')
    const coreLocalized = tFallback(t, `${base}.summary`, core, params)
    summary = tFallback(t, 'content.securityVerdict.multiSignalUpgrade', finding.summary, {
      summary: coreLocalized,
    })
  }

  return { ruleName, summary, recommendation }
}

export function localizeSecurityStage(stage: string, t: TranslateFn): string {
  const key = SECURITY_STAGE_ZH[stage]
  if (key) return tFallback(t, `content.${key}`, stage)
  return stage
}

export function localizeSecurityText(text: string, t: TranslateFn): string {
  if (!text) return text
  const exact = SECURITY_VERDICT_ZH[text]
  if (exact) return tFallback(t, `content.${exact}`, text)

  const hit = matchPatterns(text, SECURITY_VERDICT_PATTERNS)
  if (hit) {
    // Nested AMSI note inside defenderCleanDetail may still be Chinese
    if (typeof hit.params.amsiNote === 'string' && hit.params.amsiNote) {
      hit.params.amsiNote = localizeSecurityText(String(hit.params.amsiNote), t)
    }
    return tFallback(t, `content.${hit.key}`, text, hit.params)
  }
  return text
}

export function localizeError(message: string, t: TranslateFn): string {
  const exact = ERROR_ZH[message]
  if (exact) return tFallback(t, `content.${exact}`, message)

  const hit = matchPatterns(message, ERROR_PATTERNS)
  if (hit) {
    return tFallback(t, `content.${hit.key}`, message, hit.params)
  }
  // Fall through to security verdict / target label maps
  return localizeSecurityText(message, t)
}

export function localizeMigrateProgress(currentFile: string, t: TranslateFn): string {
  const key = MIGRATE_PROGRESS_ZH[currentFile]
  if (key) return tFallback(t, `content.${key}`, currentFile)
  return currentFile
}

export function localizeShortcutLocation(location: string, t: TranslateFn): string {
  const key = SHORTCUT_LOC_ZH[location]
  if (key) return tFallback(t, `content.${key}`, location)
  return location
}
