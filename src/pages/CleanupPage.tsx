import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  HardDrive,
  Info,
  Loader2,
  PowerOff,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import type {
  CleanJob,
  CleanResult,
  CleanupCategory,
  CleanupScanProgress,
  DriveSummary,
} from '../types'
import type { TabKey } from '../App'
import { formatBytes } from '../utils/format'
import { CountUp, ShimmerButton } from '../components/MotionPrimitives'
import { HeroIllustration } from '../components/HeroIllustration'
import { ScanOverlay } from '../components/RadarScanner'
import { CleanupOverlay } from '../components/CleanupOverlay'
import { Drive3DIcon } from '../components/ModuleIcons'
import {
  localizeCleanupCategory,
  localizeCleanupItem,
  localizeCleanupStep,
  useI18n,
} from '../i18n'

export interface ScopedCleanupScan {
  categories: CleanupCategory[]
  scannedAt: string
  cleanResult: CleanResult | null
}

interface CleanupPageProps {
  drives: DriveSummary[]
  scansByScope: Record<string, ScopedCleanupScan>
  scanning: boolean
  scanProgress: CleanupScanProgress | null
  cleaning: boolean
  isAdmin: boolean
  onScan: (driveRoot?: string | null) => void
  onClean: (jobs: CleanJob[], recycleReview: boolean, driveRoot?: string | null) => void
  onRestartAdmin: () => void
  onDisableHibernation: () => void
  onOpenDiskCleanup: () => void
  onOpenSteamUninstall: (appId: string) => void
  onNavigate: (tab: TabKey, options?: { drive?: string }) => void
}

/**
 * 主页 + 独立扫描结果页（按盘符独立缓存扫描状态与结果）
 */
export function CleanupPage({
  drives,
  scansByScope,
  scanning,
  scanProgress,
  cleaning,
  isAdmin,
  onScan,
  onClean,
  onRestartAdmin,
  onDisableHibernation,
  onOpenDiskCleanup,
  onOpenSteamUninstall,
  onNavigate,
}: CleanupPageProps) {
  const { t } = useI18n()
  const [view, setView] = useState<'home' | 'scan'>('home')
  /** 选中的磁盘；null 表示默认全盘/系统扫描 */
  const [selectedDriveRoot, setSelectedDriveRoot] = useState<string | null>(null)

  const scopeKey = selectedDriveRoot ?? '__all__'
  const currentScan = scansByScope[scopeKey] ?? null
  const hasScanned = currentScan !== null
  const categories = currentScan?.categories ?? []
  const cleanResult = currentScan?.cleanResult ?? null

  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set())
  const [recycleReview, setRecycleReview] = useState(true)
  const [cleaningSnapshot, setCleaningSnapshot] = useState<{ bytes: number; count: number }>({
    bytes: 0,
    count: 0,
  })
  const [expanded, setExpanded] = useState<Set<string>>(
    () =>
      new Set([
        'temp',
        'browser',
        'cn_apps',
        'apps',
        'explorer_cache',
        'games',
        'leftovers',
        'usage_traces',
        'browser_privacy',
        'broken_shortcuts',
        'drive_caches',
        'drive_logs',
      ]),
  )

  // 当切换盘符或当前盘符扫描结果更新时，同步默认勾选状态
  useEffect(() => {
    const next = new Set<string>()
    for (const cat of categories) {
      for (const item of cat.items) {
        if (item.defaultChecked) next.add(`${cat.id}:${item.id}`)
      }
    }
    setCheckedIds(next)
  }, [scopeKey, currentScan])

  useEffect(() => {
    if (scanning) setView('scan')
  }, [scanning])

  const safeCategories = useMemo(
    () => categories.filter((c) => c.safety === 'safe'),
    [categories],
  )
  const reviewCategories = useMemo(
    () => categories.filter((c) => c.safety === 'review'),
    [categories],
  )

  const totalFoundBytes = useMemo(
    () => categories.reduce((sum, c) => sum + c.totalBytes, 0),
    [categories],
  )

  const selectedBytes = useMemo(() => {
    let sum = 0
    for (const cat of categories) {
      if (cat.action === 'external_only' || cat.blocked) continue
      for (const item of cat.items) {
        if (checkedIds.has(`${cat.id}:${item.id}`)) {
          sum += item.sizeBytes
        }
      }
    }
    return sum
  }, [categories, checkedIds])

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleItem = (catId: string, itemId: string) => {
    const key = `${catId}:${itemId}`
    setCheckedIds((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const toggleCategory = (cat: CleanupCategory) => {
    if (cat.action === 'external_only' || cat.blocked) return
    const allChecked = cat.items.every((i) => checkedIds.has(`${cat.id}:${i.id}`))
    setCheckedIds((prev) => {
      const next = new Set(prev)
      for (const item of cat.items) {
        const key = `${cat.id}:${item.id}`
        if (allChecked) next.delete(key)
        else next.add(key)
      }
      return next
    })
  }

  const handleCleanClick = () => {
    const jobs: CleanJob[] = []
    for (const cat of categories) {
      if (cat.action === 'external_only' || cat.blocked) continue
      const selected = cat.items.filter((i) => checkedIds.has(`${cat.id}:${i.id}`))
      if (selected.length > 0) {
        jobs.push({ categoryId: cat.id, action: cat.action, items: selected })
      }
    }
    if (jobs.length > 0) {
      const totalItems = jobs.reduce((sum, j) => sum + j.items.length, 0)
      setCleaningSnapshot({ bytes: selectedBytes, count: totalItems })
      onClean(jobs, recycleReview, selectedDriveRoot)
    }
  }

  const selectedDrive = useMemo(
    () => drives.find((d) => d.root === selectedDriveRoot) ?? null,
    [drives, selectedDriveRoot],
  )
  const selectedDriveLetter = selectedDriveRoot?.slice(0, 2) ?? null

  const toggleDriveSelect = (root: string) => {
    setSelectedDriveRoot((prev) => (prev === root ? null : root))
  }

  /** 进入扫描页并启动针对选中盘符（或全系统）的扫描 */
  const enterScanAndStart = () => {
    setView('scan')
    onScan(selectedDriveRoot)
  }

  const scanPct =
    scanProgress && scanProgress.totalSteps > 0
      ? (scanProgress.stepIndex / scanProgress.totalSteps) * 100
      : 12

  const scanDriveLabel = selectedDriveLetter
    ? t('cleanup.scanDrive', { letter: selectedDriveLetter })
    : t('cleanup.startScan')
  const rescanDriveLabel = selectedDriveLetter
    ? t('cleanup.rescanDrive', { letter: selectedDriveLetter })
    : t('cleanup.rescan')

  const renderCategory = (cat: CleanupCategory, idx: number) => {
    const isOpen = expanded.has(cat.id)
    const isExternal = cat.action === 'external_only'
    const selectedCount = cat.items.filter((i) => checkedIds.has(`${cat.id}:${i.id}`)).length
    const allChecked = cat.items.length > 0 && selectedCount === cat.items.length
    const L = localizeCleanupCategory(cat, t)

    return (
      <motion.div
        key={cat.id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: Math.min(idx * 0.03, 0.2) }}
        className="rounded-2xl border border-blue-100/90 bg-white/90 backdrop-blur-md overflow-hidden shadow-[0_2px_12px_-4px_rgba(37,99,235,0.08)]"
      >
        <div className="flex items-center gap-3 px-4 py-3.5">
          <button
            type="button"
            disabled={cat.items.length === 0}
            onClick={() => toggleExpand(cat.id)}
            className="text-slate-400 hover:text-blue-600 disabled:opacity-30 cursor-pointer"
          >
            {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          {cat.blocked ? (
            <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
          ) : !isExternal ? (
            <input
              type="checkbox"
              checked={allChecked}
              onChange={() => toggleCategory(cat)}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
            />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          )}

          <div
            className="flex-1 min-w-0 cursor-pointer"
            onClick={() => cat.items.length > 0 && toggleExpand(cat.id)}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-slate-800 text-sm">{L.title}</span>
              {cat.requiresAdmin && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  {t('cleanup.needsAdmin')}
                </span>
              )}
              {cat.id === 'leftovers' && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                  {t('cleanup.excludedMigrated')}
                </span>
              )}
              {cat.id === 'cn_apps' && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {t('cleanup.keepChatDocs')}
                </span>
              )}
              {cat.id === 'browser_privacy' && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                  {t('cleanup.privacySafe')}
                </span>
              )}
              {cat.id === 'usage_traces' && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                  {t('cleanup.tracesOnly')}
                </span>
              )}
              {cat.id === 'broken_shortcuts' && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  {t('cleanup.brokenShortcuts')}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">{L.description}</p>
          </div>

          {cat.blocked ? (
            <button
              type="button"
              onClick={onRestartAdmin}
              className="text-xs px-3 py-1.5 rounded-full border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 shrink-0 cursor-pointer"
            >
              {t('cleanup.restartAsAdmin')}
            </button>
          ) : cat.id === 'winold' ? (
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onOpenDiskCleanup}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {t('cleanup.systemDiskCleanup')}
              </button>
              <span className="text-sm font-bold text-slate-800 tabular-nums">
                {formatBytes(cat.totalBytes)}
              </span>
            </div>
          ) : cat.id === 'hibernation' ? (
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onDisableHibernation}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
              >
                <PowerOff className="w-3.5 h-3.5" />
                {t('cleanup.disableHibernation')}
              </button>
              <span className="text-sm font-bold text-slate-800 tabular-nums">
                {formatBytes(cat.totalBytes)}
              </span>
            </div>
          ) : (
            <span className="text-sm font-bold text-slate-800 tabular-nums shrink-0">
              {formatBytes(cat.totalBytes)}
            </span>
          )}
        </div>

        {L.note && (
          <div className="px-11 py-2 border-t border-slate-100 bg-amber-50/60 text-[11px] text-amber-800 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span>{L.note}</span>
          </div>
        )}

        <AnimatePresence initial={false}>
          {isOpen && cat.items.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="border-t border-slate-100 bg-slate-50/70 divide-y divide-slate-100 overflow-hidden"
            >
              {cat.items.map((item) => {
                const key = `${cat.id}:${item.id}`
                const LI = localizeCleanupItem(item, t)
                return (
                  <div key={key} className="flex items-center gap-3 px-11 py-2.5 text-xs">
                    {!isExternal && (
                      <input
                        type="checkbox"
                        checked={checkedIds.has(key)}
                        onChange={() => toggleItem(cat.id, item.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-slate-800 font-medium truncate">{LI.name}</div>
                      <div className="text-slate-400 truncate mt-0.5">{item.paths[0]}</div>
                    </div>
                    <span className="text-slate-500 shrink-0">{LI.detail}</span>
                    {item.appId && (
                      <button
                        type="button"
                        onClick={() => onOpenSteamUninstall(item.appId!)}
                        className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 shrink-0 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {t('cleanup.steamUninstall')}
                      </button>
                    )}
                    <span className="font-semibold text-slate-700 tabular-nums shrink-0 w-18 text-right">
                      {formatBytes(item.sizeBytes)}
                    </span>
                  </div>
                )
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    )
  }

  // —— 独立扫描结果页 ——
  if (view === 'scan') {
    return (
      <div className="space-y-5">
        <ScanOverlay
          open={scanning}
          foundBytes={scanProgress?.foundBytes ?? 0}
          stepTitle={localizeCleanupStep(scanProgress?.stepTitle || '', t)}
          progressPct={scanPct}
        />

        <CleanupOverlay
          open={cleaning}
          targetBytes={cleaningSnapshot.bytes || selectedBytes}
          itemCount={cleaningSnapshot.count}
          scopeLabel={selectedDriveLetter ? `${selectedDriveLetter} 盘垃圾` : '系统垃圾'}
        />

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setView('home')}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer shadow-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t('cleanup.backHome')}
          </button>

          <div className="text-center min-w-0">
            <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">
              {scanning
                ? selectedDriveLetter
                  ? t('cleanup.scanningDrive', { letter: selectedDriveLetter })
                  : t('cleanup.scanning')
                : hasScanned
                  ? selectedDriveLetter
                    ? t('cleanup.scanResultDrive', { letter: selectedDriveLetter })
                    : t('cleanup.scanResult')
                  : selectedDriveLetter
                    ? t('cleanup.spaceScanDrive', { letter: selectedDriveLetter })
                    : t('cleanup.spaceScan')}
            </h1>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {scanning
                ? selectedDriveLetter
                  ? t('cleanup.scanningDriveHint', { letter: selectedDriveLetter })
                  : t('cleanup.scanningHint')
                : hasScanned
                  ? categories.length > 0
                    ? t('cleanup.foundSummary', {
                        count: categories.length,
                        size: formatBytes(totalFoundBytes),
                        time: currentScan.scannedAt,
                      })
                    : t('cleanup.cleanEmpty', {
                        scope: selectedDriveLetter
                          ? t('cleanup.driveScope', { letter: selectedDriveLetter })
                          : t('cleanup.systemScope'),
                        time: currentScan.scannedAt,
                      })
                  : t('cleanup.clickRescan')}
            </p>
          </div>

          <button
            type="button"
            disabled={scanning || cleaning}
            onClick={enterScanAndStart}
            className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white/90 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {rescanDriveLabel}
          </button>
        </div>

        <AnimatePresence>
          {cleanResult && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 flex items-center gap-3 text-sm text-emerald-800 shadow-sm"
            >
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                {t('cleanup.cleanSuccess', {
                  freed: formatBytes(cleanResult.freedBytes),
                  recycled:
                    cleanResult.recycledBytes > 0
                      ? t('cleanup.cleanSuccessRecycled', {
                          size: formatBytes(cleanResult.recycledBytes),
                        })
                      : '',
                  files: cleanResult.deletedFiles,
                  skipped: formatBytes(cleanResult.skippedBytes),
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!scanning && !hasScanned && (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 py-16 text-center space-y-4">
            <HardDrive className="w-10 h-10 text-blue-400 mx-auto" />
            <div>
              <div className="text-base font-bold text-slate-800">
                {selectedDriveLetter
                  ? t('cleanup.notScannedDrive', { letter: selectedDriveLetter })
                  : t('cleanup.notScanned')}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {selectedDriveLetter
                  ? t('cleanup.notScannedDriveHint', { letter: selectedDriveLetter })
                  : t('cleanup.notScannedHint')}
              </p>
            </div>
            <ShimmerButton
              disabled={cleaning}
              onClick={enterScanAndStart}
              className="rounded-full px-8 py-3 text-sm font-bold from-[#3490ff] via-[#2574fc] to-[#1a5df5]"
            >
              <Search className="w-4 h-4" />
              {scanDriveLabel}
            </ShimmerButton>
          </div>
        )}

        {!scanning && hasScanned && categories.length === 0 && (
          <div className="rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/60 py-16 text-center space-y-4 shadow-sm">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <div className="text-lg font-extrabold text-slate-900">
                {selectedDriveLetter
                  ? t('cleanup.driveClean', { letter: selectedDriveLetter })
                  : t('cleanup.systemClean')}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {t('cleanup.cleanEmptyDetail', { time: currentScan.scannedAt })}
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setView('home')}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {t('cleanup.backHome')}
              </button>
              <ShimmerButton
                disabled={cleaning}
                onClick={enterScanAndStart}
                className="rounded-full px-6 py-2.5 text-xs font-bold from-[#3490ff] via-[#2574fc] to-[#1a5df5]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {rescanDriveLabel}
              </ShimmerButton>
            </div>
          </div>
        )}

        {!scanning && categories.length > 0 && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-blue-100/90 bg-gradient-to-r from-[#eef5ff] via-white to-[#f0f7ff] px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div>
                <div className="text-xs text-slate-500 font-medium">{t('cleanup.selectedSpace')}</div>
                <CountUp
                  value={selectedBytes}
                  formatter={formatBytes}
                  className="text-2xl font-black text-slate-900 tabular-nums"
                />
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recycleReview}
                    onChange={(e) => setRecycleReview(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>{t('cleanup.recycleReview')}</span>
                </label>
                <ShimmerButton
                  disabled={cleaning || selectedBytes === 0}
                  onClick={handleCleanClick}
                  className="rounded-full px-6 py-2.5 text-sm font-bold from-[#2574fc] via-[#1d63eb] to-[#1a5df5] shadow-[0_10px_24px_-6px_rgba(37,116,252,0.5)]"
                >
                  {cleaning ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                  {cleaning
                    ? t('cleanup.releasing')
                    : t('cleanup.oneClickFree', { size: formatBytes(selectedBytes) })}
                </ShimmerButton>
              </div>
            </div>

            <div className="flex items-center justify-between px-1">
              <span className="text-sm font-bold text-slate-800">
                {t('cleanup.detailTitle', { count: categories.length })}
              </span>
              <span className="text-xs font-bold text-blue-600 tabular-nums">
                {t('common.total', { size: formatBytes(totalFoundBytes) })}
              </span>
            </div>

            {safeCategories.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 px-1">
                  <ShieldCheck className="w-4 h-4" />
                  {t('cleanup.safeSection')}
                </div>
                <div className="space-y-2">{safeCategories.map(renderCategory)}</div>
              </div>
            )}

            {reviewCategories.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 px-1">
                  <AlertTriangle className="w-4 h-4" />
                  {t('cleanup.reviewSection')}
                </div>
                <div className="space-y-2">{reviewCategories.map(renderCategory)}</div>
              </div>
            )}
          </section>
        )}

        {scanning && (
          <div className="rounded-3xl border border-blue-100 bg-white/60 py-20 text-center text-sm text-slate-500">
            {t('cleanup.scanningPlaceholder')}
          </div>
        )}
      </div>
    )
  }

  // —— 首页 ——
  return (
    <div className="space-y-5">
      <section className="flex flex-col md:flex-row items-center justify-between gap-4 pt-1 pb-2">
        <div className="space-y-4 flex-1">
          <div className="space-y-1">
            <h1 className="text-[34px] font-black tracking-tight text-slate-900 leading-[1.18] italic">
              {t('cleanup.hero.prefix')}
              <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
                {t('cleanup.hero.highlight1')}
              </span>
              <br />
              {t('cleanup.hero.mid')}
              <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
                {t('cleanup.hero.highlight2')}
              </span>
              {t('cleanup.hero.suffix')}
            </h1>
            <div className="flex items-center gap-2 text-sm text-slate-600 pt-1.5 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                {t('cleanup.tagline')}
                {isAdmin && (
                  <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold">
                    {t('cleanup.adminMode')}
                  </span>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1 flex-wrap">
            {!hasScanned ? (
              <ShimmerButton
                disabled={scanning || cleaning}
                onClick={enterScanAndStart}
                className="rounded-full px-8 py-3.5 text-base font-bold from-[#3490ff] via-[#2574fc] to-[#1a5df5] shadow-[0_10px_26px_-6px_rgba(37,116,252,0.55)]"
              >
                <Search className="w-5 h-5" />
                {scanDriveLabel}
                <ChevronRight className="w-4 h-4 ml-0.5" />
              </ShimmerButton>
            ) : (
              <>
                <ShimmerButton
                  disabled={cleaning}
                  onClick={() => setView('scan')}
                  className={`rounded-full px-7 py-3 text-sm font-bold ${
                    categories.length === 0
                      ? 'from-emerald-500 via-teal-500 to-cyan-500 shadow-[0_10px_24px_-6px_rgba(16,185,129,0.45)]'
                      : 'from-[#2574fc] via-[#1d63eb] to-[#1a5df5] shadow-[0_10px_24px_-6px_rgba(37,116,252,0.5)]'
                  }`}
                >
                  {categories.length === 0 ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <HardDrive className="w-4 h-4" />
                  )}
                  {categories.length === 0
                    ? selectedDriveLetter
                      ? t('cleanup.viewReportCleanDrive', { letter: selectedDriveLetter })
                      : t('cleanup.viewReportClean')
                    : selectedDriveLetter
                      ? t('cleanup.viewResultDrive', {
                          letter: selectedDriveLetter,
                          size: formatBytes(totalFoundBytes),
                        })
                      : t('cleanup.viewResult', { size: formatBytes(totalFoundBytes) })}
                </ShimmerButton>
                <button
                  type="button"
                  disabled={scanning || cleaning}
                  onClick={enterScanAndStart}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-blue-200 bg-white/90 px-7 py-3 text-sm font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer shadow-[0_10px_24px_-6px_rgba(37,116,252,0.18)]"
                >
                  <RefreshCw className="w-4 h-4" />
                  {rescanDriveLabel}
                </button>
              </>
            )}
          </div>
          {selectedDriveLetter && (
            <p className="text-xs text-blue-600 font-medium">
              {t('cleanup.selectedHint', {
                letter: selectedDriveLetter,
                label: selectedDrive?.label ? ` · ${selectedDrive.label}` : '',
              })}
            </p>
          )}
        </div>

        <HeroIllustration scanning={scanning || cleaning} />
      </section>

      <section className="rounded-2xl border border-white/90 bg-white/75 backdrop-blur-xl p-4 shadow-[0_6px_24px_-10px_rgba(37,99,235,0.12)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
              <HardDrive className="w-3.5 h-3.5" />
            </span>
            {t('cleanup.diskInfo')}
            <span className="text-[11px] font-medium text-slate-400">
              {selectedDriveLetter
                ? t('cleanup.driveSelected', { letter: selectedDriveLetter })
                : t('cleanup.driveUnselected')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('spacemap')}
            className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-500 hover:text-blue-600 cursor-pointer transition-colors rounded-full px-2 py-1"
          >
            {t('cleanup.moreDiskInfo')}
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {drives.map((drive) => {
            const pct = drive.totalBytes > 0 ? (drive.usedBytes / drive.totalBytes) * 100 : 0
            const isSystem = drive.root.toUpperCase().startsWith('C:')
            const lowSpace = pct >= 85
            const active = selectedDriveRoot === drive.root
            const driveScanned = Boolean(scansByScope[drive.root])
            const letter = drive.root.slice(0, 2)
            return (
              <button
                key={drive.root}
                type="button"
                onClick={() => toggleDriveSelect(drive.root)}
                className={`rounded-xl bg-white/95 p-3.5 text-left transition-all cursor-pointer space-y-2.5 ${
                  active
                    ? 'ring-2 ring-blue-400/70 shadow-[0_8px_20px_-8px_rgba(37,99,235,0.35)]'
                    : 'border border-slate-200/80 hover:border-blue-300 hover:shadow-md hover:shadow-blue-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {driveScanned && (
                      <span
                        title={t('cleanup.cachedTitle')}
                        className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                      />
                    )}
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {drive.label
                        ? t('common.labeledDisk', { label: drive.label, letter })
                        : t('common.localDisk', { letter })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {active && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-600 text-white">
                        {t('common.selected')}
                      </span>
                    )}
                    {isSystem && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-600">
                        {t('common.ssd')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <Drive3DIcon isSystem={isSystem} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-slate-900 tabular-nums truncate">
                      {formatBytes(drive.usedBytes)}{' '}
                      <span className="font-normal text-slate-400">
                        / {formatBytes(drive.totalBytes)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, pct)}%` }}
                        transition={{ duration: 0.65, ease: 'easeOut' }}
                        className={`h-full rounded-full ${
                          lowSpace
                            ? 'bg-gradient-to-r from-orange-400 to-rose-500'
                            : 'bg-gradient-to-r from-blue-500 to-sky-400'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>{t('common.usedPct', { pct: pct.toFixed(1) })}</span>
                  <span className={active ? 'text-blue-600 font-semibold' : 'text-slate-400'}>
                    {active ? t('common.clickToDeselect') : drive.fileSystem || t('common.ntfs')}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
