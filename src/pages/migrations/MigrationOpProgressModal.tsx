import { AnimatePresence, motion } from 'motion/react'
import { Loader2 } from 'lucide-react'
import type { MigrationProgress } from '../../types'
import { formatBytes } from '../../utils/format'
import { ScanBeam } from '../../components/MotionPrimitives'
import { localizeMigrateProgress, useI18n } from '../../i18n'
import type { ActiveMigrationOp } from './types'

interface MigrationOpProgressModalProps {
  activeOp: ActiveMigrationOp | null
  opProgress: MigrationProgress | null
  opPct: number
}

/**
 * 执行中实时进度 / Loading 模态弹窗
 */
export function MigrationOpProgressModal({
  activeOp,
  opProgress,
  opPct,
}: MigrationOpProgressModalProps) {
  const { t } = useI18n()

  return (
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
  )
}
