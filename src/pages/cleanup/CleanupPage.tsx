import { useEffect, useMemo, useState } from 'react'
import type { CleanJob, CleanupCategory } from '../../types'
import { useI18n } from '../../i18n'
import type { CleanupPageProps } from './types'
import { CleanupHomeView } from './CleanupHomeView'
import { CleanupScanView } from './CleanupScanView'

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

  // —— 独立扫描结果页 ——
  if (view === 'scan') {
    return (
      <CleanupScanView
        scanning={scanning}
        cleaning={cleaning}
        scanProgress={scanProgress}
        scanPct={scanPct}
        cleaningSnapshot={cleaningSnapshot}
        selectedBytes={selectedBytes}
        selectedDriveLetter={selectedDriveLetter}
        hasScanned={hasScanned}
        categories={categories}
        safeCategories={safeCategories}
        reviewCategories={reviewCategories}
        totalFoundBytes={totalFoundBytes}
        currentScan={currentScan}
        cleanResult={cleanResult}
        recycleReview={recycleReview}
        setRecycleReview={setRecycleReview}
        expanded={expanded}
        checkedIds={checkedIds}
        rescanDriveLabel={rescanDriveLabel}
        scanDriveLabel={scanDriveLabel}
        onBackHome={() => setView('home')}
        onRescan={enterScanAndStart}
        onCleanClick={handleCleanClick}
        onToggleExpand={toggleExpand}
        onToggleItem={toggleItem}
        onToggleCategory={toggleCategory}
        onRestartAdmin={onRestartAdmin}
        onDisableHibernation={onDisableHibernation}
        onOpenDiskCleanup={onOpenDiskCleanup}
        onOpenSteamUninstall={onOpenSteamUninstall}
      />
    )
  }

  // —— 首页 ——
  return (
    <CleanupHomeView
      drives={drives}
      scansByScope={scansByScope}
      scanning={scanning}
      cleaning={cleaning}
      isAdmin={isAdmin}
      hasScanned={hasScanned}
      categoriesLength={categories.length}
      totalFoundBytes={totalFoundBytes}
      selectedDriveRoot={selectedDriveRoot}
      selectedDriveLetter={selectedDriveLetter}
      selectedDrive={selectedDrive}
      scanDriveLabel={scanDriveLabel}
      rescanDriveLabel={rescanDriveLabel}
      onEnterScanAndStart={enterScanAndStart}
      onViewScan={() => setView('scan')}
      onToggleDriveSelect={toggleDriveSelect}
      onNavigate={onNavigate}
    />
  )
}
