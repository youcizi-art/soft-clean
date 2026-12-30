import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  Link2,
  Loader2,
  PlusCircle,
  Radar,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react'
import type {
  ExternalLinkEntry,
  MigrationProgress,
  MigrationRecord,
  MigrationStatus,
} from '../types'
import { formatBytes, formatDateTime } from '../utils/format'
import { CountUp, ScanBeam, SpotlightCard } from '../components/MotionPrimitives'
import { localizeMigrateProgress, useI18n } from '../i18n'

export interface ActiveMigrationOp {
  id: string
  action: 'free_space' | 'restore'
  label: string
}

interface MigrationsPageProps {
  records: MigrationRecord[]
  externalLinks: ExternalLinkEntry[]
  hasScannedExternal: boolean
  scanningExternal: boolean
  includeSameDriveLinks: boolean
  adoptingPath: string | null
  activeOp: ActiveMigrationOp | null
  opProgress: MigrationProgress | null
  onRefresh: () => void
  onScanExternalLinks: (includeSameDrive: boolean) => void
  onAdoptExternalLink: (entry: ExternalLinkEntry) => void
  onRevealPath: (path: string) => void
  onOpenDirectory: (path: string) => void
  onFreeSpace: (record: MigrationRecord) => void
  onRestore: (record: MigrationRecord) => void
}

/**
 * 已迁移连接台账与外部连接发现管理页面
 */
export function MigrationsPage({
  records,
  externalLinks,
  hasScannedExternal,
  scanningExternal,
  includeSameDriveLinks,
  adoptingPath,
  activeOp,
  opProgress,
  onRefresh,
  onScanExternalLinks,
  onAdoptExternalLink,
  onRevealPath,
  onOpenDirectory,
  onFreeSpace,
  onRestore,
}: MigrationsPageProps) {
  const { t, localeTag } = useI18n()
  const [activeTab, setActiveTab] = useState<'managed' | 'external'>('managed')
  const [confirmFreeRecord, setConfirmFreeRecord] = useState<MigrationRecord | null>(null)
  const [confirmRestoreRecord, setConfirmRestoreRecord] = useState<MigrationRecord | null>(null)

  const statusMeta = useMemo(
    (): Record<MigrationStatus, { label: string; className: string }> => ({
      healthy: {
        label: t('migrations.statusHealthy'),
        className: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
      },
      has_backup: {
        label: t('migrations.statusHasBackup'),
        className: 'bg-blue-500/15 text-blue-700 border-blue-500/30',
      },
      target_missing: {
        label: t('migrations.statusTargetMissing'),
        className: 'bg-rose-500/15 text-rose-700 border-rose-500/30',
      },
      volume_offline: {
        label: t('migrations.statusVolumeOffline'),
        className: 'bg-amber-500/15 text-amber-700 border-amber-500/30',
      },
      link_missing: {
        label: t('migrations.statusLinkMissing'),
        className: 'bg-amber-500/15 text-amber-700 border-amber-500/30',
      },
      target_mismatch: {
        label: t('migrations.statusTargetMismatch'),
        className: 'bg-rose-500/15 text-rose-700 border-rose-500/30',
      },
    }),
    [t],
  )

  const totalSaved = records.reduce((acc, r) => acc + r.sizeBytes, 0)
  const pendingFreeBytes = records
    .filter((r) => Boolean(r.backupPath))
    .reduce((acc, r) => acc + r.sizeBytes, 0)

  const opPct =
    opProgress && opProgress.totalBytes > 0
      ? Math.min(100, (opProgress.copiedBytes / opProgress.totalBytes) * 100)
      : opProgress && opProgress.totalFiles > 0
        ? Math.min(100, (opProgress.copiedFiles / opProgress.totalFiles) * 100)
        : 0

  const triggerExternalScan = (includeSame: boolean) => {
    setActiveTab('external')
    onScanExternalLinks(includeSame)
  }

  return (
    <div className="space-y-5">
      {/* 顶部累计减负汇总卡片 */}
      <div className="flex items-center justify-between flex-wrap gap-4 rounded-3xl border border-white/90 bg-white/85 backdrop-blur-xl p-6 shadow-[0_12px_36px_-18px_rgba(37,99,235,0.22)]">
        <div>
          <div className="text-xs font-medium text-slate-500">{t('migrations.transferred')}</div>
          <div className="flex items-baseline gap-3 mt-1 flex-wrap">
            <CountUp
              value={totalSaved}
              formatter={formatBytes}
              className="text-4xl font-extrabold text-slate-900 tabular-nums"
            />
            <span className="text-xs text-slate-500">
              {t('migrations.managedCount', { count: records.length })}
            </span>
            {pendingFreeBytes > 0 && (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                {t('migrations.pendingFree', { size: formatBytes(pendingFreeBytes) })}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={scanningExternal || Boolean(activeOp)}
            onClick={() => triggerExternalScan(includeSameDriveLinks)}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-blue-500/25 hover:from-sky-600 hover:to-blue-700 disabled:opacity-50 cursor-pointer"
          >
            {scanningExternal ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Radar className="w-3.5 h-3.5" />
            )}
            {scanningExternal ? t('migrations.scanningLinks') : t('migrations.scanLinks')}
          </button>
          <button
            type="button"
            disabled={Boolean(activeOp)}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t('migrations.refreshStatus')}
          </button>
        </div>
      </div>

      {/* 子标签切换栏：CizhenyuClean 托管 / 外部发现 */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white/80 border border-slate-200/80 p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setActiveTab('managed')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'managed'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('migrations.managedTab', { count: records.length })}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('external')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'external'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('migrations.externalTab', { count: externalLinks.length })}
          </button>
        </div>

        {activeTab === 'external' && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSameDriveLinks}
              disabled={scanningExternal}
              onChange={(e) => triggerExternalScan(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>{t('migrations.includeSameDrive')}</span>
          </label>
        )}
      </div>

      {/* Tab 1: CizhenyuClean 托管列表 */}
      {activeTab === 'managed' &&
        (records.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/75 py-16 text-center space-y-2">
            <Link2 className="w-9 h-9 text-slate-300 mx-auto" />
            <p className="text-sm text-slate-500">{t('migrations.emptyManaged')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {records.map((rec) => {
              const meta = statusMeta[rec.status]
              const isThisBusy = activeOp?.id === rec.id
              const anyBusy = Boolean(activeOp)
              return (
                <SpotlightCard
                  key={rec.id}
                  className="rounded-2xl border border-white/90 bg-white/90 backdrop-blur-xl p-4 shadow-[0_4px_18px_-8px_rgba(37,99,235,0.12)]"
                >
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900">{rec.label}</span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-semibold ${meta.className}`}
                        >
                          {rec.status === 'healthy' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {meta.label}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200/80 tabular-nums">
                          {formatBytes(rec.sizeBytes)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-slate-500 min-w-0">
                        <span className="shrink-0">{t('migrations.originalPath')}</span>
                        <button
                          type="button"
                          onClick={() => onOpenDirectory(rec.sourcePath)}
                          title={t('migrations.openDirTitle', { path: rec.sourcePath })}
                          className="min-w-0 truncate text-left text-slate-700 hover:text-blue-600 hover:underline cursor-pointer transition-colors"
                        >
                          {rec.sourcePath}
                        </button>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-slate-500 min-w-0">
                        <span className="shrink-0">{t('migrations.realStorage')}</span>
                        <button
                          type="button"
                          onClick={() => onOpenDirectory(rec.targetPath)}
                          title={t('migrations.openDirTitle', { path: rec.targetPath })}
                          className="min-w-0 truncate text-left text-blue-600 hover:text-blue-700 hover:underline cursor-pointer transition-colors"
                        >
                          {rec.targetPath}
                        </button>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {t('migrations.fileMeta', {
                          files: rec.fileCount,
                          date: formatDateTime(rec.createdAt, localeTag),
                        })}
                        {rec.backupPath && (
                          <span className="ml-2 text-blue-600 font-medium">
                            {t('migrations.backupHint')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {rec.backupPath && (
                        <button
                          type="button"
                          disabled={anyBusy}
                          onClick={() => setConfirmFreeRecord(rec)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2574fc] to-[#1a5df5] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-500/30 hover:from-blue-600 hover:to-blue-700 disabled:opacity-50 cursor-pointer"
                        >
                          {isThisBusy && activeOp?.action === 'free_space' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          {isThisBusy && activeOp?.action === 'free_space'
                            ? t('migrations.freeing')
                            : t('migrations.freeSpace')}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={
                          anyBusy || (rec.status !== 'healthy' && rec.status !== 'has_backup')
                        }
                        onClick={() => setConfirmRestoreRecord(rec)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                      >
                        {isThisBusy && activeOp?.action === 'restore' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Undo2 className="w-3.5 h-3.5" />
                        )}
                        {isThisBusy && activeOp?.action === 'restore'
                          ? t('migrations.restoring')
                          : t('migrations.oneClickRestore')}
                      </button>
                    </div>
                  </div>
                </SpotlightCard>
              )
            })}
          </div>
        ))}

      {/* Tab 2: 外部发现的连接列表 */}
      {activeTab === 'external' && (
        <div className="space-y-3">
          {scanningExternal ? (
            <div className="rounded-3xl border border-blue-100 bg-white/80 py-14 px-8 text-center space-y-4">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
              <div>
                <div className="text-sm font-bold text-slate-800">
                  {t('migrations.scanningExternal')}
                </div>
                <p className="text-xs text-slate-500 mt-1">{t('migrations.scanningExternalHint')}</p>
              </div>
              <div className="max-w-sm mx-auto">
                <ScanBeam active />
              </div>
            </div>
          ) : !hasScannedExternal ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white/75 py-16 text-center space-y-3">
              <Radar className="w-9 h-9 text-sky-400 mx-auto" />
              <div>
                <div className="text-sm font-bold text-slate-800">{t('migrations.findExternal')}</div>
                <p className="text-xs text-slate-500 mt-1">{t('migrations.findExternalHint')}</p>
              </div>
              <button
                type="button"
                onClick={() => triggerExternalScan(includeSameDriveLinks)}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-2 text-xs font-bold text-white shadow-md shadow-blue-500/25 hover:from-sky-600 hover:to-blue-700 cursor-pointer"
              >
                <Radar className="w-3.5 h-3.5" />
                {t('migrations.scanNow')}
              </button>
            </div>
          ) : externalLinks.length === 0 ? (
            <div className="rounded-3xl border border-emerald-200/80 bg-emerald-50/50 py-14 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <div className="text-sm font-bold text-slate-800">
                {t('migrations.noneFound', {
                  scope: includeSameDriveLinks ? '' : t('migrations.crossDriveScope'),
                })}
              </div>
              <p className="text-xs text-slate-500">
                {includeSameDriveLinks
                  ? t('migrations.noneFoundSame')
                  : t('migrations.noneFoundCross')}
              </p>
            </div>
          ) : (
            externalLinks.map((item) => {
              const meta = statusMeta[item.status]
              const isAdopting = adoptingPath === item.sourcePath
              return (
                <SpotlightCard
                  key={item.sourcePath}
                  className="rounded-2xl border border-sky-100 bg-white/90 backdrop-blur-xl p-4 shadow-[0_4px_18px_-8px_rgba(14,165,233,0.14)]"
                >
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900">{item.label}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                          {item.linkType === 'junction'
                            ? t('migrations.externalJunction')
                            : t('migrations.externalSymlink')}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            item.isCrossDrive
                              ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                              : 'bg-slate-50 text-slate-500 border border-slate-200'
                          }`}
                        >
                          {item.isCrossDrive
                            ? t('migrations.crossRedirect')
                            : t('migrations.sameDriveLink')}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-semibold ${meta.className}`}
                        >
                          {item.status === 'healthy' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {meta.label}
                        </span>
                        {item.sizeBytes > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200/80 tabular-nums">
                            {formatBytes(item.sizeBytes)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-xs text-slate-500 min-w-0">
                        <span className="shrink-0">{t('migrations.originalPath')}</span>
                        <button
                          type="button"
                          onClick={() => onOpenDirectory(item.sourcePath)}
                          title={t('migrations.openDirTitle', { path: item.sourcePath })}
                          className="min-w-0 truncate text-left text-slate-700 hover:text-blue-600 hover:underline cursor-pointer transition-colors"
                        >
                          {item.sourcePath}
                        </button>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-slate-500 min-w-0">
                        <span className="shrink-0">{t('migrations.realStorage')}</span>
                        <button
                          type="button"
                          onClick={() => onOpenDirectory(item.targetPath)}
                          title={t('migrations.openDirTitle', { path: item.targetPath })}
                          className="min-w-0 truncate text-left text-blue-600 hover:text-blue-700 hover:underline cursor-pointer transition-colors"
                        >
                          {item.targetPath}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onRevealPath(item.sourcePath)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        {t('migrations.revealSource')}
                      </button>
                      {item.status === 'healthy' && (
                        <button
                          type="button"
                          onClick={() => onRevealPath(item.targetPath)}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          {t('migrations.revealTarget')}
                        </button>
                      )}
                      {item.canAdopt && (
                        <button
                          type="button"
                          disabled={Boolean(adoptingPath) || Boolean(activeOp)}
                          onClick={() => onAdoptExternalLink(item)}
                          title={t('migrations.adoptTitle')}
                          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2574fc] to-[#1a5df5] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-500/25 hover:from-blue-600 hover:to-blue-700 disabled:opacity-50 cursor-pointer"
                        >
                          {isAdopting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <PlusCircle className="w-3.5 h-3.5" />
                          )}
                          {isAdopting ? t('migrations.adopting') : t('migrations.adopt')}
                        </button>
                      )}
                    </div>
                  </div>
                </SpotlightCard>
              )
            })
          )}
        </div>
      )}

      {/* 释放空间二次确认弹窗 */}
      <AnimatePresence>
        {confirmFreeRecord && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              className="w-full max-w-md rounded-3xl border border-white/90 bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      {t('migrations.confirmFreeTitle')}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t('migrations.confirmFreeEstimate', {
                        size: formatBytes(confirmFreeRecord.sizeBytes),
                      })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmFreeRecord(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 space-y-1.5 leading-relaxed">
                <div className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                  {t('migrations.confirmFreeBefore')}
                </div>
                <p>{t('migrations.confirmFreeBody', { label: confirmFreeRecord.label })}</p>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-[11px] text-slate-600 space-y-1">
                <div className="truncate">
                  <span className="text-slate-400">{t('migrations.willDeleteBackup')}</span>
                  {confirmFreeRecord.backupPath}
                </div>
                <div className="truncate">
                  <span className="text-slate-400">{t('migrations.dataKeptAt')}</span>
                  <span className="text-blue-600 font-medium">{confirmFreeRecord.targetPath}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmFreeRecord(null)}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {t('migrations.keepForNow')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = confirmFreeRecord
                    setConfirmFreeRecord(null)
                    onFreeSpace(target)
                  }}
                  className="rounded-full bg-gradient-to-r from-[#2574fc] to-[#1a5df5] px-5 py-2 text-xs font-bold text-white shadow-md shadow-blue-500/30 hover:from-blue-600 hover:to-blue-700 cursor-pointer"
                >
                  {t('migrations.freeNow')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 一键还原二次确认弹窗 */}
      <AnimatePresence>
        {confirmRestoreRecord && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              className="w-full max-w-md rounded-3xl border border-white/90 bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    <Undo2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      {t('migrations.confirmRestoreTitle')}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t('migrations.confirmRestoreEstimate', {
                        size: formatBytes(confirmRestoreRecord.sizeBytes),
                      })}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmRestoreRecord(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                {t('migrations.confirmRestoreBody', { label: confirmRestoreRecord.label })}
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmRestoreRecord(null)}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = confirmRestoreRecord
                    setConfirmRestoreRecord(null)
                    onRestore(target)
                  }}
                  className="rounded-full bg-gradient-to-r from-indigo-600 to-blue-600 px-5 py-2 text-xs font-bold text-white shadow-md shadow-indigo-500/25 hover:from-indigo-700 hover:to-blue-700 cursor-pointer"
                >
                  {t('migrations.startRestore')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 执行中实时进度 / Loading 模态弹窗 */}
      <AnimatePresence>
        {activeOp && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-md p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              className="w-full max-w-md rounded-3xl border border-white/90 bg-white/95 p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-blue-500/30 shrink-0">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-extrabold text-slate-900">
                    {activeOp.action === 'free_space'
                      ? t('migrations.opFreeing')
                      : t('migrations.opRestoring')}
                  </h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">{activeOp.label}</p>
                </div>
                {opProgress && opProgress.totalBytes > 0 && (
                  <span className="text-lg font-black text-blue-600 tabular-nums shrink-0">
                    {opPct.toFixed(0)}%
                  </span>
                )}
              </div>

              <div className="space-y-2">
                <ScanBeam
                  active
                  progress={opProgress && opProgress.totalBytes > 0 ? opPct : undefined}
                />
                <div className="flex items-center justify-between gap-3 text-[11px] text-slate-500">
                  <span className="truncate">
                    {opProgress?.currentFile
                      ? localizeMigrateProgress(opProgress.currentFile, t)
                      : activeOp.action === 'free_space'
                        ? t('migrations.opFreeingFile')
                        : t('migrations.opRestoringFile')}
                  </span>
                  {opProgress && opProgress.totalBytes > 0 && (
                    <span className="shrink-0 tabular-nums font-medium text-slate-700">
                      {formatBytes(opProgress.copiedBytes)} / {formatBytes(opProgress.totalBytes)}
                    </span>
                  )}
                </div>
                {opProgress && opProgress.totalFiles > 0 && (
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {t('migrations.opFilesProgress', {
                      copied: opProgress.copiedFiles,
                      total: opProgress.totalFiles,
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
