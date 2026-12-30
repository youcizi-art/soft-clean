import { AnimatePresence, motion } from 'motion/react'
import { Undo2, X } from 'lucide-react'
import type { MigrationRecord } from '../../types'
import { formatBytes } from '../../utils/format'
import { useI18n } from '../../i18n'

interface ConfirmRestoreModalProps {
  record: MigrationRecord | null
  onClose: () => void
  onConfirm: (record: MigrationRecord) => void
}

/**
 * 一键还原二次确认弹窗
 */
export function ConfirmRestoreModal({
  record,
  onClose,
  onConfirm,
}: ConfirmRestoreModalProps) {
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
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <Undo2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {t('migrations.confirmRestoreTitle')}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t('migrations.confirmRestoreEstimate', {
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

            <p className="text-xs text-slate-600 leading-relaxed">
              {t('migrations.confirmRestoreBody', { label: record.label })}
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = record
                  onClose()
                  onConfirm(target)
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
  )
}
