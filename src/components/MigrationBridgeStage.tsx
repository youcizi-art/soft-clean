import { motion } from 'motion/react'
import { CheckCircle2, Folder, HardDrive, Link2, ShieldAlert } from 'lucide-react'
import { useI18n } from '../i18n'
import type { MigrationProgress, PathClassification } from '../types'
import { basename, formatBytes } from '../utils/format'

interface MigrationBridgeStageProps {
  sourcePath: string
  targetPath: string
  classification: PathClassification | null
  migrating: boolean
  progress: MigrationProgress | null
  targetFreeBytes?: number
}

/**
 * C 盘 → Junction 连接能量桥 → 目标大盘 的可视化传送舞台
 */
export function MigrationBridgeStage({
  sourcePath,
  targetPath,
  classification,
  migrating,
  progress,
  targetFreeBytes,
}: MigrationBridgeStageProps) {
  const { t } = useI18n()
  const srcDrive = sourcePath.trim().slice(0, 2).toUpperCase() || 'C:'
  const dstDrive = targetPath.trim().slice(0, 2).toUpperCase() || 'D:'
  const isForbidden = classification?.level === 'forbidden'
  const isRecommended = classification?.level === 'recommended'
  const pct =
    progress && progress.totalBytes > 0
      ? Math.min(100, (progress.copiedBytes / progress.totalBytes) * 100)
      : 0

  return (
    <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-white/10 bg-gradient-to-br from-white via-slate-50/80 to-indigo-50/50 dark:from-slate-900/95 dark:via-slate-900/90 dark:to-indigo-950/50 p-5 shadow-[0_12px_36px_-14px_rgba(37,99,235,0.2)]">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_180px_1fr] items-center gap-4">
        {/* 左侧：源目录节点 */}
        <div
          className={`rounded-2xl border p-4 transition-all ${
            isForbidden
              ? 'border-red-400/60 bg-red-500/10'
              : isRecommended
                ? 'border-emerald-400/50 bg-emerald-500/10'
                : 'border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-white/5'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <HardDrive className="w-4 h-4 text-blue-500" />
              {t('bridge.sourceDrive', { drive: srcDrive })}
            </span>
            {classification && (
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  isForbidden
                    ? 'bg-red-500/20 text-red-700 dark:text-red-300'
                    : isRecommended
                      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {isForbidden ? (
                  <ShieldAlert className="w-3 h-3" />
                ) : (
                  <CheckCircle2 className="w-3 h-3" />
                )}
                {classification.badge}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white truncate">
            <Folder className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="truncate">
              {sourcePath ? basename(sourcePath) : t('bridge.pickSource')}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1">
            {sourcePath || t('bridge.sourceHint')}
          </div>
        </div>

        {/* 中间：动态粒子传送管道 */}
        <div className="flex flex-col items-center justify-center gap-2 py-2">
          <div className="relative w-full h-10 flex items-center justify-center">
            <div className="absolute inset-x-0 h-[3px] rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              {!isForbidden && (
                <motion.div
                  className={`h-full w-1/2 rounded-full bg-gradient-to-r ${
                    migrating
                      ? 'from-transparent via-cyan-400 to-emerald-400'
                      : 'from-transparent via-blue-500/70 to-transparent'
                  }`}
                  initial={{ x: '-100%' }}
                  animate={{ x: '260%' }}
                  transition={{
                    duration: migrating ? 0.9 : 2.2,
                    repeat: Infinity,
                    ease: 'linear',
                  }}
                />
              )}
            </div>

            {/* 发光粒子球 */}
            {migrating && (
              <>
                <motion.span
                  className="absolute w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_12px_#22d3ee]"
                  initial={{ x: -72, opacity: 0 }}
                  animate={{ x: 72, opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 0.9, repeat: Infinity, ease: 'linear' }}
                />
                <motion.span
                  className="absolute w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]"
                  initial={{ x: -72, opacity: 0 }}
                  animate={{ x: 72, opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 0.9, delay: 0.45, repeat: Infinity, ease: 'linear' }}
                />
              </>
            )}

            <motion.div
              animate={migrating ? { scale: [1, 1.12, 1] } : undefined}
              transition={{ duration: 1.1, repeat: Infinity }}
              className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center border shadow-md ${
                isForbidden
                  ? 'bg-red-500/20 border-red-400/50 text-red-500'
                  : migrating
                    ? 'bg-gradient-to-br from-cyan-500 to-blue-600 border-cyan-300/60 text-white shadow-cyan-500/40'
                    : 'bg-white dark:bg-slate-800 border-blue-300/60 dark:border-blue-500/40 text-blue-600 dark:text-cyan-400'
              }`}
            >
              <Link2 className="w-4 h-4" />
            </motion.div>
          </div>

          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            {migrating
              ? t('bridge.transferring', { pct: pct.toFixed(0) })
              : isForbidden
                ? t('bridge.blocked')
                : t('bridge.junctionLink')}
          </span>
        </div>

        {/* 右侧：目标大盘节点 */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <HardDrive className="w-4 h-4 text-emerald-500" />
              {t('bridge.targetDrive', { drive: dstDrive })}
            </span>
            {typeof targetFreeBytes === 'number' && targetFreeBytes > 0 && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 tabular-nums">
                {t('bridge.freeSpace', { size: formatBytes(targetFreeBytes) })}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white truncate">
            <Folder className="w-4 h-4 text-emerald-500 shrink-0" />
            <span className="truncate">
              {targetPath ? basename(targetPath) : t('bridge.pickTarget')}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1">
            {targetPath || t('bridge.targetHint')}
          </div>
        </div>
      </div>
    </div>
  )
}
