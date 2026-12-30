import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  BadgeCheck,
  CheckCircle2,
  Globe,
  Info,
} from 'lucide-react'
import type {
  CloudIntelResult,
  DefenderCheckResult,
  ThreatCategory,
  ThreatFinding,
} from '../../types'
import {
  localizeFinding,
  localizeSecurityText,
  useI18n,
} from '../../i18n'
import type { SeverityMeta } from './types'

interface FindingCardProps {
  finding: ThreatFinding
  isAdvisory: boolean
  severityMeta: SeverityMeta
  categoryLabels: Record<ThreatCategory, string>
  busyId: string | null
  defenderResults: Record<string, DefenderCheckResult>
  verifyingPath: string | null
  intelResults: Record<string, CloudIntelResult>
  queryingIntelId: string | null
  onRevealFile: (path: string) => void
  onVerifyWithDefender: (path: string) => void
  onQueryCloudIntel: (finding: ThreatFinding) => void
  onTrustFinding: (finding: ThreatFinding) => void
  onQuarantineFinding: (finding: ThreatFinding) => void
}

export function FindingCard({
  finding,
  isAdvisory,
  severityMeta,
  categoryLabels,
  busyId,
  defenderResults,
  verifyingPath,
  intelResults,
  queryingIntelId,
  onRevealFile,
  onVerifyWithDefender,
  onQueryCloudIntel,
  onTrustFinding,
  onQuarantineFinding,
}: FindingCardProps) {
  const { t } = useI18n()
  const sev = severityMeta[finding.severity]
  const isBusy = busyId === finding.id
  const isOfficial = finding.trustTier === 'official_builtin'
  const defenderRes = defenderResults[finding.filePath]
  const isVerifying = verifyingPath === finding.filePath
  const intelRes = intelResults[finding.id]
  const isQueryingIntel = queryingIntelId === finding.id
  const LF = localizeFinding(finding, t)

  return (
    <div
      className={`rounded-2xl bg-white/95 p-4 space-y-2.5 shadow-[0_4px_16px_-8px_rgba(37,99,235,0.12)] ${
        isAdvisory ? 'ring-1 ring-sky-100' : 'ring-1 ring-rose-100'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${sev.cls}`}>
              {sev.label}
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
              {categoryLabels[finding.category]}
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 font-mono">
              {t('security.confidence', { n: finding.confidence })}
            </span>
            {isOfficial && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 font-medium">
                {t('security.officialBuiltin')}
              </span>
            )}
          </div>
          <div className="text-sm font-semibold flex items-center gap-1.5 text-slate-900">
            {isAdvisory ? (
              <Info className="w-4 h-4 text-sky-500 shrink-0" />
            ) : finding.severity === 'critical' ? (
              <AlertOctagon className="w-4 h-4 text-rose-500 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            )}
            {LF.ruleName}
          </div>
          <div className="text-[11px] font-mono text-slate-400 truncate">{finding.filePath}</div>
        </div>
      </div>

      <p className="text-xs text-slate-600 leading-relaxed">{LF.summary}</p>
      {finding.evidence && (
        <pre className="text-[11px] font-mono bg-slate-50 rounded-xl p-2.5 overflow-x-auto text-slate-600">
          {localizeSecurityText(finding.evidence, t)}
        </pre>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onRevealFile(finding.filePath)}
          className="text-xs px-2.5 py-1.5 rounded-full border border-slate-200 hover:bg-slate-50 cursor-pointer"
        >
          {t('security.locateFile')}
        </button>
        {!isAdvisory && (
          <button
            type="button"
            disabled={isBusy || isVerifying}
            onClick={() => onVerifyWithDefender(finding.filePath)}
            className="text-xs px-2.5 py-1.5 rounded-full border border-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
          >
            {isVerifying ? t('security.defenderVerifying') : t('security.defenderVerify')}
          </button>
        )}
        {!isAdvisory && (
          <button
            type="button"
            disabled={isBusy || isQueryingIntel}
            onClick={() => onQueryCloudIntel(finding)}
            title={t('security.intelTitle')}
            className="text-xs px-2.5 py-1.5 rounded-full border border-violet-200 text-violet-700 hover:bg-violet-50 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            {isQueryingIntel ? t('security.intelQuerying') : t('security.intelQuery')}
          </button>
        )}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onTrustFinding(finding)}
          className="text-xs px-2.5 py-1.5 rounded-full border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
        >
          <BadgeCheck className="w-3.5 h-3.5" />
          {t('security.trustFile')}
        </button>
        {!isAdvisory && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onQuarantineFinding(finding)}
            className="text-xs px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-medium flex items-center gap-1 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5" />
            {t('security.quarantine')}
          </button>
        )}
      </div>

      {defenderRes && (
        <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <strong>{localizeSecurityText(defenderRes.verdict, t)}</strong>：
          {localizeSecurityText(defenderRes.detail, t)}
        </div>
      )}

      {intelRes && (
        <div
          className={`rounded-xl px-3 py-2 text-xs ${
            intelRes.hashMatched || intelRes.iocMatched
              ? 'bg-rose-50 text-rose-800 border border-rose-200'
              : 'bg-violet-50/70 text-violet-900 border border-violet-100'
          }`}
        >
          <div className="font-semibold">{localizeSecurityText(intelRes.verdict, t)}</div>
          <div className="text-[11px] opacity-85 mt-0.5">
            {localizeSecurityText(intelRes.detail, t)}
          </div>
        </div>
      )}

      <div className="text-xs text-emerald-700 flex items-center gap-1.5">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{t('security.recommendation', { text: LF.recommendation })}</span>
      </div>
    </div>
  )
}
