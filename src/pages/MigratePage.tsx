import { useEffect, useMemo, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import type {
  DriveSummary,
  MigrationPreset,
  MigrationProgress,
  PathClassification,
  PrecheckReport,
} from '../types'
import { basename, formatBytes } from '../utils/format'
import { ScanBeam, ShimmerButton, SpotlightCard } from '../components/MotionPrimitives'
import { MigrationBridgeStage } from '../components/MigrationBridgeStage'
import {
  localizeError,
  localizeMigrateProgress,
  localizePreset,
  localizeRisk,
  useI18n,
} from '../i18n'

interface MigratePageProps {
  drives: DriveSummary[]
  presets: MigrationPreset[]
  measuringPresets: boolean
  initialSource: string
  progress: MigrationProgress | null
  migrating: boolean
  onRefreshPresetSizes: () => void
  onPrecheck: (sourcePath: string, targetPath: string) => Promise<PrecheckReport>
  onStartMigrate: (params: {
    sourcePath: string
    targetPath: string
    label?: string
    keepBackup: boolean
  }) => Promise<void>
  onCancelMigrate: (sourcePath: string) => void
}

const CATEGORY_ALL = '__all__'

/**
 * 目录迁移（双盘粒子传送舞台 + 29 项精选大目录 Bento 卡片）
 */
export function MigratePage({
  drives,
  presets,
  measuringPresets,
  initialSource,
  progress,
  migrating,
  onRefreshPresetSizes,
  onPrecheck,
  onStartMigrate,
  onCancelMigrate,
}: MigratePageProps) {
  const { t } = useI18n()
  const nonSystemDrive = drives.find((d) => !d.root.toUpperCase().startsWith('C:'))?.root || 'D:\\'
  const [sourcePath, setSourcePath] = useState(initialSource)
  const [targetPath, setTargetPath] = useState(() =>
    initialSource ? `${nonSystemDrive}CizhenyuClean\\${basename(initialSource)}` : '',
  )
  const [label, setLabel] = useState('')
  const [activeCategory, setActiveCategory] = useState(CATEGORY_ALL)
  const [keepBackup, setKeepBackup] = useState(true)
  const [checking, setChecking] = useState(false)
  const [report, setReport] = useState<PrecheckReport | null>(null)
  const [classification, setClassification] = useState<PathClassification | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (initialSource) {
      setSourcePath(initialSource)
      setTargetPath(`${nonSystemDrive}CizhenyuClean\\${basename(initialSource)}`)
      setReport(null)
    }
  }, [initialSource, nonSystemDrive])

  useEffect(() => {
    const trimmed = sourcePath.trim()
    if (!trimmed) {
      setClassification(null)
      return
    }
    const timer = window.setTimeout(() => {
      void invoke<PathClassification>('classify_migration_path', { path: trimmed })
        .then(setClassification)
        .catch(() => setClassification(null))
    }, 180)
    return () => window.clearTimeout(timer)
  }, [sourcePath])

  const targetDriveSummary = useMemo(() => {
    const prefix = targetPath.trim().slice(0, 2).toUpperCase()
    return drives.find((d) => d.root.toUpperCase().startsWith(prefix))
  }, [drives, targetPath])

  const categories = useMemo(() => {
    const set = new Set<string>([CATEGORY_ALL])
    for (const p of presets) set.add(p.category)
    return Array.from(set)
  }, [presets])

  const filteredPresets = useMemo(
    () =>
      activeCategory === CATEGORY_ALL
        ? presets
        : presets.filter((p) => p.category === activeCategory),
    [presets, activeCategory],
  )

  const pickSource = async () => {
    const picked = await open({
      directory: true,
      multiple: false,
      title: t('migrate.pickSourceTitle'),
    })
    if (typeof picked === 'string') {
      setSourcePath(picked)
      setTargetPath(`${nonSystemDrive}CizhenyuClean\\${basename(picked)}`)
      setReport(null)
    }
  }

  const pickTarget = async () => {
    const picked = await open({
      directory: true,
      multiple: false,
      title: t('migrate.pickTargetTitle'),
    })
    if (typeof picked === 'string') {
      const name = sourcePath ? basename(sourcePath) : 'MigratedData'
      setTargetPath(`${picked.replace(/[\\/]+$/, '')}\\${name}`)
      setReport(null)
    }
  }

  const handlePresetClick = (preset: MigrationPreset) => {
    const localized = localizePreset(preset, t)
    setSourcePath(preset.path)
    setLabel(localized.label)
    setTargetPath(`${nonSystemDrive}CizhenyuClean\\${basename(preset.path)}`)
    setReport(null)
    setErrorMsg(null)
  }

  const localizedClassification = classification
    ? localizeRisk(classification.badge, classification.reason, t, {
        label: label || basename(sourcePath),
      })
    : null

  const handlePrecheck = async () => {
    if (!sourcePath.trim() || !targetPath.trim()) {
      setErrorMsg(t('migrate.fillPaths'))
      return
    }
    setErrorMsg(null)
    setChecking(true)
    try {
      const res = await onPrecheck(sourcePath.trim(), targetPath.trim())
      setReport(res)
    } catch (err) {
      setErrorMsg(String(err))
    } finally {
      setChecking(false)
    }
  }

  const handleStart = async () => {
    if (!report?.canProceed) return
    setErrorMsg(null)
    try {
      await onStartMigrate({
        sourcePath: report.sourcePath,
        targetPath: report.targetPath,
        label: label.trim() || undefined,
        keepBackup,
      })
      setReport(null)
    } catch (err) {
      setErrorMsg(String(err))
    }
  }

  const pct =
    progress && progress.totalBytes > 0
      ? Math.min(100, (progress.copiedBytes / progress.totalBytes) * 100)
      : 0

  const isForbidden = classification?.level === 'forbidden'

  return (
    <div className="space-y-5">
      {/* 顶部双盘粒子传送舞台 */}
      <MigrationBridgeStage
        sourcePath={sourcePath}
        targetPath={targetPath}
        classification={classification}
        migrating={migrating}
        progress={progress}
        targetFreeBytes={targetDriveSummary?.freeBytes}
      />

      {/* 路径配置 + 实时分级 */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-slate-900/75 backdrop-blur-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {t('migrate.sourceLabel')}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={sourcePath}
                onChange={(e) => {
                  setSourcePath(e.target.value)
                  setReport(null)
                }}
                placeholder={t('migrate.sourcePlaceholder')}
                className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={pickSource}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                {t('common.browse')}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {t('migrate.targetLabel')}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={targetPath}
                onChange={(e) => {
                  setTargetPath(e.target.value)
                  setReport(null)
                }}
                placeholder={t('migrate.targetPlaceholder')}
                className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={pickTarget}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                {t('common.select')}
              </button>
            </div>
          </div>
        </div>

        {classification && localizedClassification && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
              classification.level === 'forbidden'
                ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                : classification.level === 'recommended'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300'
            }`}
          >
            {classification.level === 'forbidden' ? (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            ) : classification.level === 'recommended' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>
              <strong>{localizedClassification.badge}：</strong>
              {localizedClassification.reason}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={keepBackup}
              onChange={(e) => setKeepBackup(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
            />
            <span>{t('migrate.keepBackup')}</span>
          </label>

          <ShimmerButton
            disabled={checking || migrating || isForbidden || !sourcePath.trim() || !targetPath.trim()}
            onClick={handlePrecheck}
            className="py-2 px-4 text-xs"
          >
            <ShieldCheck className="w-4 h-4" />
            {checking ? t('migrate.prechecking') : t('migrate.doPrecheck')}
          </ShimmerButton>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* 预检报告 */}
      {report && (
        <div
          className={`rounded-2xl border p-5 space-y-4 backdrop-blur-xl ${
            report.canProceed
              ? 'border-emerald-500/40 bg-emerald-500/10'
              : 'border-rose-500/40 bg-rose-500/10'
          }`}
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              {report.canProceed ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-500" />
              )}
              <span className="font-bold text-sm text-slate-900 dark:text-white">
                {report.canProceed ? t('migrate.precheckPass') : t('migrate.precheckFail')}
              </span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {t('migrate.pendingMigrate', {
                size: formatBytes(report.sizeBytes),
                files: report.fileCount,
                free: formatBytes(report.targetFreeBytes),
              })}
            </div>
          </div>

          {report.blockingReasons.length > 0 && (
            <ul className="space-y-1 text-xs text-rose-700 dark:text-rose-300 list-disc list-inside">
              {report.blockingReasons.map((reason) => (
                <li key={reason}>{localizeError(reason, t)}</li>
              ))}
            </ul>
          )}

          {report.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/15 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4" />
                <span>{report.warnings.map((w) => localizeError(w, t)).join('；')}</span>
              </div>
              {report.lockedBy.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {report.lockedBy.map((proc) => (
                    <span
                      key={proc.pid}
                      className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-white/80 dark:bg-slate-900/70 border border-amber-500/30 text-amber-900 dark:text-amber-200"
                    >
                      <Lock className="w-3 h-3" />
                      {proc.name} (PID {proc.pid})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {report.canProceed && (
            <div className="flex justify-end">
              <ShimmerButton variant="emerald" disabled={migrating} onClick={handleStart}>
                <Play className="w-4 h-4" />
                {t('migrate.startAtomic')}
              </ShimmerButton>
            </div>
          )}
        </div>
      )}

      {/* 实时迁移进度条 */}
      {migrating && progress && (
        <div className="rounded-2xl border border-cyan-500/35 bg-cyan-500/10 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-cyan-900 dark:text-cyan-200">
              {t('migrate.migrating', { pct: pct.toFixed(1) })}
            </span>
            <button
              type="button"
              onClick={() => onCancelMigrate(sourcePath)}
              className="text-xs px-3 py-1 rounded-full border border-cyan-400/40 bg-white/80 dark:bg-slate-900/60 text-cyan-800 dark:text-cyan-200 cursor-pointer"
            >
              {t('migrate.cancelMigrate')}
            </button>
          </div>
          <ScanBeam active progress={pct} />
          <div className="flex justify-between text-[11px] text-cyan-700 dark:text-cyan-300 truncate gap-4">
            <span className="truncate">
              {progress.currentFile
                ? localizeMigrateProgress(progress.currentFile, t)
                : t('migrate.verifyingDir')}
            </span>
            <span className="shrink-0 tabular-nums">
              {formatBytes(progress.copiedBytes)} / {formatBytes(progress.totalBytes)}
            </span>
          </div>
        </div>
      )}

      {/* 精选全球高频大目录 Bento 卡片网格 */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-slate-900/75 backdrop-blur-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('migrate.presetsTitle')}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {t('migrate.presetsHint')}
            </p>
          </div>
          <button
            type="button"
            disabled={measuringPresets}
            onClick={onRefreshPresetSizes}
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${measuringPresets ? 'animate-spin' : ''}`} />
            {measuringPresets ? t('migrate.measuring') : t('migrate.refreshSizes')}
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`text-xs px-3 py-1 rounded-full font-medium transition-colors cursor-pointer ${
                activeCategory === cat
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/15'
              }`}
            >
              {cat === CATEGORY_ALL
                ? t('migrate.categoryAll')
                : localizePreset(
                    {
                      id: '_',
                      category: cat,
                      label: cat,
                      description: '',
                    },
                    t,
                  ).category}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[380px] overflow-y-auto pr-1">
          {filteredPresets.map((p) => {
            const disabled = !p.exists || p.isAlreadyMigrated || migrating || p.riskLevel === 'forbidden'
            const LP = localizePreset(p, t)
            return (
              <SpotlightCard
                key={p.id}
                onClick={disabled ? undefined : () => handlePresetClick(p)}
                spotlightColor={
                  p.riskLevel === 'forbidden'
                    ? 'rgba(244,63,94,0.16)'
                    : 'rgba(16,185,129,0.16)'
                }
                className={`text-left rounded-2xl border p-3.5 transition-all ${
                  !p.exists
                    ? 'border-slate-200/50 dark:border-white/5 bg-slate-50/50 dark:bg-white/[0.02] opacity-55'
                    : p.isAlreadyMigrated
                      ? 'border-violet-500/35 bg-violet-500/10'
                      : p.riskLevel === 'forbidden'
                        ? 'border-rose-500/35 bg-rose-500/10'
                        : 'border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-white/[0.04] hover:border-emerald-400/70 cursor-pointer'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {LP.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                      {LP.tip || LP.description}
                    </div>
                  </div>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-md shrink-0 font-semibold ${
                      !p.exists
                        ? 'bg-slate-200/70 dark:bg-white/10 text-slate-500'
                        : p.isAlreadyMigrated
                          ? 'bg-violet-500/20 text-violet-700 dark:text-violet-300'
                          : p.riskLevel === 'forbidden'
                            ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                            : p.riskLevel === 'recommended'
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {!p.exists
                      ? t('migrate.notFound')
                      : p.isAlreadyMigrated
                        ? t('migrate.alreadyMigrated')
                        : p.riskLevel === 'forbidden'
                          ? t('migrate.officialMigrate')
                          : p.riskLevel === 'recommended'
                            ? t('migrate.recommended')
                            : t('migrate.caution')}
                  </span>
                </div>

                {p.exists && !p.isAlreadyMigrated && (
                  <div className="mt-3 pt-2 border-t border-slate-100 dark:border-white/10 flex items-baseline justify-between tabular-nums">
                    <span className="text-[10px] text-slate-400">{LP.category}</span>
                    <span className="text-sm font-extrabold text-slate-900 dark:text-cyan-300">
                      {p.sizeBytes > 0
                        ? formatBytes(p.sizeBytes)
                        : measuringPresets
                          ? t('migrate.calculating')
                          : '0 B'}
                    </span>
                  </div>
                )}
              </SpotlightCard>
            )
          })}
        </div>
      </div>
    </div>
  )
}
