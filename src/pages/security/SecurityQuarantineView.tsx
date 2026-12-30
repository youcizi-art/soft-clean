import { Archive, ArrowLeft, RotateCcw, Trash2 } from 'lucide-react'
import type { QuarantineRecord } from '../../types'
import { formatBytes } from '../../utils/format'
import { localizeSecurityText, useI18n } from '../../i18n'
import type { SeverityMeta } from './types'

interface SecurityQuarantineViewProps {
  quarantineRecords: QuarantineRecord[]
  severityMeta: SeverityMeta
  busyId: string | null
  onBack: () => void
  onRestoreQuarantine: (id: string) => void
  onDeleteQuarantine: (id: string) => void
}

export function SecurityQuarantineView({
  quarantineRecords,
  severityMeta,
  busyId,
  onBack,
  onRestoreQuarantine,
  onDeleteQuarantine,
}: SecurityQuarantineViewProps) {
  const { t } = useI18n()

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-sm"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        {t('security.backSecurity')}
      </button>
      <h1 className="text-xl font-extrabold text-slate-900">{t('security.quarantineTitle')}</h1>
      <div className="space-y-3">
        {quarantineRecords.length === 0 ? (
          <div className="rounded-2xl bg-white/80 py-14 text-center text-xs text-slate-400 space-y-2">
            <Archive className="w-8 h-8 text-slate-300 mx-auto" />
            <div>{t('security.quarantineEmptyState')}</div>
          </div>
        ) : (
          quarantineRecords.map((rec) => {
            const sev = severityMeta[rec.severity]
            const isBusy = busyId === rec.id
            return (
              <div
                key={rec.id}
                className="rounded-2xl bg-white/95 p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_4px_16px_-8px_rgba(37,99,235,0.12)]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-semibold ${sev.cls}`}>
                      {sev.label}
                    </span>
                    <span className="text-sm font-semibold">{rec.fileName}</span>
                    <span className="text-[11px] text-slate-400">{formatBytes(rec.sizeBytes)}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {t('security.reason', {
                      reason: localizeSecurityText(rec.reason, t),
                    })}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 truncate">
                    {t('security.originalPath', { path: rec.originalPath })}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRestoreQuarantine(rec.id)}
                    className="text-xs px-3 py-1.5 rounded-full border border-slate-300 hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t('security.restore')}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onDeleteQuarantine(rec.id)}
                    className="text-xs px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t('security.destroy')}
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
