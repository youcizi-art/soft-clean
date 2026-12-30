import { AlertTriangle } from 'lucide-react'
import type { JournalEntry } from '../types'
import { useI18n } from '../i18n'

interface RecoveryBannerProps {
  recoveryTasks: JournalEntry[]
  onRecover: (taskId: string, action: 'rollback' | 'finish') => void
}

export function RecoveryBanner({ recoveryTasks, onRecover }: RecoveryBannerProps) {
  const { t } = useI18n()

  return (
    <>
      {recoveryTasks.map((task) => (
        <div
          key={task.taskId}
          className="rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 flex items-center justify-between gap-4 shadow-sm"
        >
          <div className="flex items-center gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {t('recovery.detected', {
                label: task.label,
                path: task.sourcePath,
                state: task.state,
              })}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onRecover(task.taskId, 'rollback')}
              className="text-xs px-3 py-1 rounded-full border border-amber-300 bg-white text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              {t('recovery.rollback')}
            </button>
            <button
              type="button"
              onClick={() => void onRecover(task.taskId, 'finish')}
              className="text-xs px-3 py-1 rounded-full bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
            >
              {t('recovery.continue')}
            </button>
          </div>
        </div>
      ))}
    </>
  )
}
