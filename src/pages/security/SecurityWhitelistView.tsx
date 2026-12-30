import { ArrowLeft, BadgeCheck, ShieldCheck } from 'lucide-react'
import type { SecurityEngineInfo, WhitelistEntry } from '../../types'
import { useI18n } from '../../i18n'

interface SecurityWhitelistViewProps {
  engineInfo: SecurityEngineInfo | null
  whitelistEntries: WhitelistEntry[]
  busyId: string | null
  onBack: () => void
  onRemoveWhitelist: (id: string) => void
}

export function SecurityWhitelistView({
  engineInfo,
  whitelistEntries,
  busyId,
  onBack,
  onRemoveWhitelist,
}: SecurityWhitelistViewProps) {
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
      <h1 className="text-xl font-extrabold text-slate-900">{t('security.whitelistTitle')}</h1>

      {engineInfo && engineInfo.builtinAgentProfiles.length > 0 && (
        <div className="rounded-2xl bg-white/95 p-4 space-y-3 shadow-[0_4px_16px_-8px_rgba(16,185,129,0.16)]">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-extrabold text-slate-900">
                {t('security.builtinBaseline', {
                  count: engineInfo.builtinAgentProfiles.length,
                })}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {t('security.builtinBaselineDesc')}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {engineInfo.builtinAgentProfiles.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 text-[11px]"
              >
                <div className="font-bold text-slate-800">{p.name}</div>
                <div className="text-slate-400">{p.vendor}</div>
                <div
                  className="text-emerald-700 font-mono truncate mt-0.5"
                  title={p.allowedDomains.join(', ')}
                >
                  {t('security.domains', { domains: p.allowedDomains.join(', ') })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="text-sm font-bold text-slate-800 pt-1">{t('security.customWhitelist')}</div>
      <div className="space-y-3">
        {whitelistEntries.length === 0 ? (
          <div className="rounded-2xl bg-white/80 py-14 text-center text-xs text-slate-400 space-y-2">
            <BadgeCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <div>{t('security.whitelistEmptyState')}</div>
          </div>
        ) : (
          whitelistEntries.map((entry) => {
            const isBusy = busyId === entry.id
            return (
              <div
                key={entry.id}
                className="rounded-2xl bg-white/95 p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_4px_16px_-8px_rgba(37,99,235,0.12)]"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{entry.fileName}</span>
                    <span className="text-[11px] text-slate-400">{entry.note}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate">
                    {t('security.pathLabel', { path: entry.filePath })}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 truncate">
                    {t('security.sha256Label', { hash: entry.sha256 })}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRemoveWhitelist(entry.id)}
                  className="text-xs px-3 py-1.5 rounded-full border border-slate-300 hover:bg-slate-50 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {t('security.revokeTrust')}
                </button>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
