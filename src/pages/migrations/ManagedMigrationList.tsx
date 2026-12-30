import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Loader2,
  Sparkles,
  Undo2,
} from 'lucide-react'
import type { MigrationRecord, MigrationStatus } from '../../types'
import { formatBytes, formatDateTime } from '../../utils/format'
import { SpotlightCard } from '../../components/MotionPrimitives'
import { useI18n } from '../../i18n'
import type { ActiveMigrationOp } from './types'

interface ManagedMigrationListProps {
  records: MigrationRecord[]
  statusMeta: Record<MigrationStatus, { label: string; className: string }>
  activeOp: ActiveMigrationOp | null
  onOpenDirectory: (path: string) => void
  onConfirmFree: (record: MigrationRecord) => void
  onConfirmRestore: (record: MigrationRecord) => void
}

/**
 * CizhenyuClean 托管迁移记录列表
 */
export function ManagedMigrationList({
  records,
  statusMeta,
  activeOp,
  onOpenDirectory,
  onConfirmFree,
  onConfirmRestore,
}: ManagedMigrationListProps) {
  const { t, localeTag } = useI18n()

  if (records.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-300 bg-white/75 py-16 text-center space-y-2">
        <Link2 className="w-9 h-9 text-slate-300 mx-auto" />
        <p className="text-sm text-slate-500">{t('migrations.emptyManaged')}</p>
      </div>
    )
  }

  return (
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
                    onClick={() => onConfirmFree(rec)}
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
                  onClick={() => onConfirmRestore(rec)}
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
  )
}
