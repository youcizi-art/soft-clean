import { AnimatePresence, motion } from 'motion/react'
import { ShieldCheck, Sparkles, X } from 'lucide-react'
import type { MigrationRecord } from '../../types'
import { formatBytes } from '../../utils/format'
import { useI18n } from '../../i18n'

interface ConfirmFreeSpaceModalProps {
  record: MigrationRecord | null
  onClose: () => void
  onConfirm: (record: MigrationRecord) => void
}

/**
 * 释放空间二次确认弹窗
 */
export function ConfirmFreeSpaceModal({
  record,
  onClose,
  onConfirm,
}: ConfirmFreeSpaceModalProps) {
  const { t } = useI18n()

  return (
    <AnimatePresence>
      {record && (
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
                      size: formatBytes(record.sizeBytes),
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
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
              <p>{t('migrations.confirmFreeBody', { label: record.label })}</p>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-[11px] text-slate-600 space-y-1">
              <div className="truncate">
                <span className="text-slate-400">{t('migrations.willDeleteBackup')}</span>
                {record.backupPath}
              </div>
              <div className="truncate">
                <span className="text-slate-400">{t('migrations.dataKeptAt')}</span>
                <span className="text-blue-600 font-medium">{record.targetPath}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {t('migrations.keepForNow')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = record
                  onClose()
                  onConfirm(target)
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
  )
}
