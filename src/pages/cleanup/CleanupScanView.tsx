import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  HardDrive,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import type {
  CleanResult,
  CleanupCategory,
  CleanupScanProgress,
} from '../../types'
import { formatBytes } from '../../utils/format'
import { CountUp, ShimmerButton } from '../../components/MotionPrimitives'
import { ScanOverlay } from '../../components/RadarScanner'
import { CleanupOverlay } from '../../components/CleanupOverlay'
import { localizeCleanupStep, useI18n } from '../../i18n'
import { CleanupCategoryPanel } from './CleanupCategoryPanel'

interface CleanupScanViewProps {
  scanning: boolean
  cleaning: boolean
  scanProgress: CleanupScanProgress | null
  scanPct: number
  cleaningSnapshot: { bytes: number; count: number }
  selectedBytes: number
  selectedDriveLetter: string | null
  hasScanned: boolean
  categories: CleanupCategory[]
  safeCategories: CleanupCategory[]
  reviewCategories: CleanupCategory[]
  totalFoundBytes: number
  currentScan: { scannedAt: string; cleanResult: CleanResult | null } | null
  cleanResult: CleanResult | null
  recycleReview: boolean
  setRecycleReview: (value: boolean) => void
  expanded: Set<string>
  checkedIds: Set<string>
  rescanDriveLabel: string
  scanDriveLabel: string
  onBackHome: () => void
  onRescan: () => void
  onCleanClick: () => void
  onToggleExpand: (id: string) => void
  onToggleItem: (catId: string, itemId: string) => void
  onToggleCategory: (cat: CleanupCategory) => void
  onRestartAdmin: () => void
  onDisableHibernation: () => void
  onOpenDiskCleanup: () => void
  onOpenSteamUninstall: (appId: string) => void
}

export function CleanupScanView({
  scanning,
  cleaning,
  scanProgress,
  scanPct,
  cleaningSnapshot,
  selectedBytes,
  selectedDriveLetter,
  hasScanned,
  categories,
  safeCategories,
  reviewCategories,
  totalFoundBytes,
  currentScan,
  cleanResult,
  recycleReview,
  setRecycleReview,
  expanded,
  checkedIds,
  rescanDriveLabel,
  scanDriveLabel,
  onBackHome,
  onRescan,
  onCleanClick,
  onToggleExpand,
  onToggleItem,
  onToggleCategory,
  onRestartAdmin,
  onDisableHibernation,
  onOpenDiskCleanup,
  onOpenSteamUninstall,
}: CleanupScanViewProps) {
  const { t } = useI18n()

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
        scopeLabel={
          selectedDriveLetter
            ? t('cleanupOverlay.driveJunk', { letter: selectedDriveLetter })
            : t('cleanupOverlay.systemJunk')
        }
      />

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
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
                      time: currentScan!.scannedAt,
                    })
                  : t('cleanup.cleanEmpty', {
                      scope: selectedDriveLetter
                        ? t('cleanup.driveScope', { letter: selectedDriveLetter })
                        : t('cleanup.systemScope'),
                      time: currentScan!.scannedAt,
                    })
                : t('cleanup.clickRescan')}
          </p>
        </div>

        <button
          type="button"
          disabled={scanning || cleaning}
          onClick={onRescan}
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
            onClick={onRescan}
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
              {t('cleanup.cleanEmptyDetail', { time: currentScan!.scannedAt })}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {t('cleanup.backHome')}
            </button>
            <ShimmerButton
              disabled={cleaning}
              onClick={onRescan}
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
                onClick={onCleanClick}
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
              <div className="space-y-2">
                {safeCategories.map((cat, idx) => (
                  <CleanupCategoryPanel
                    key={cat.id}
                    cat={cat}
                    idx={idx}
                    expanded={expanded}
                    checkedIds={checkedIds}
                    onToggleExpand={onToggleExpand}
                    onToggleItem={onToggleItem}
                    onToggleCategory={onToggleCategory}
                    onRestartAdmin={onRestartAdmin}
                    onDisableHibernation={onDisableHibernation}
                    onOpenDiskCleanup={onOpenDiskCleanup}
                    onOpenSteamUninstall={onOpenSteamUninstall}
                  />
                ))}
              </div>
            </div>
          )}

          {reviewCategories.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 px-1">
                <AlertTriangle className="w-4 h-4" />
                {t('cleanup.reviewSection')}
              </div>
              <div className="space-y-2">
                {reviewCategories.map((cat, idx) => (
                  <CleanupCategoryPanel
                    key={cat.id}
                    cat={cat}
                    idx={idx}
                    expanded={expanded}
                    checkedIds={checkedIds}
                    onToggleExpand={onToggleExpand}
                    onToggleItem={onToggleItem}
                    onToggleCategory={onToggleCategory}
                    onRestartAdmin={onRestartAdmin}
                    onDisableHibernation={onDisableHibernation}
                    onOpenDiskCleanup={onOpenDiskCleanup}
                    onOpenSteamUninstall={onOpenSteamUninstall}
                  />
                ))}
              </div>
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
