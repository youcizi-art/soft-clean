import { ArrowLeft, ShieldCheck, Square } from 'lucide-react'
import type {
  AiAssetKind,
  CloudIntelResult,
  DefenderCheckResult,
  SecurityScanProgress,
  SecurityScanReport,
  ThreatCategory,
  ThreatFinding,
  ThreatSeverity,
} from '../../types'
import { formatBytes } from '../../utils/format'
import { ScanOverlay } from '../../components/RadarScanner'
import {
  localizeSecurityStage,
  localizeSecurityText,
  useI18n,
} from '../../i18n'
import { FindingCard } from './FindingCard'
import type { ResultTab, SeverityMeta } from './types'

interface SecurityResultViewProps {
  scanning: boolean
  cancelling: boolean
  scanProgress: SecurityScanProgress | null
  scanPct: number
  report: SecurityScanReport | null
  resultTab: ResultTab
  severityFilter: ThreatSeverity | 'all'
  filteredFindings: ThreatFinding[]
  severityMeta: SeverityMeta
  categoryLabels: Record<ThreatCategory, string>
  assetKindLabels: Record<AiAssetKind, string>
  busyId: string | null
  defenderResults: Record<string, DefenderCheckResult>
  verifyingPath: string | null
  intelResults: Record<string, CloudIntelResult>
  queryingIntelId: string | null
  onBackHome: () => void
  onCancelScan: () => void
  onSetResultTab: (tab: ResultTab) => void
  onSetSeverityFilter: (filter: ThreatSeverity | 'all') => void
  onRevealFile: (path: string) => void
  onVerifyWithDefender: (path: string) => void
  onQueryCloudIntel: (finding: ThreatFinding) => void
  onTrustFinding: (finding: ThreatFinding) => void
  onQuarantineFinding: (finding: ThreatFinding) => void
}

export function SecurityResultView({
  scanning,
  cancelling,
  scanProgress,
  scanPct,
  report,
  resultTab,
  severityFilter,
  filteredFindings,
  severityMeta,
  categoryLabels,
  assetKindLabels,
  busyId,
  defenderResults,
  verifyingPath,
  intelResults,
  queryingIntelId,
  onBackHome,
  onCancelScan,
  onSetResultTab,
  onSetSeverityFilter,
  onRevealFile,
  onVerifyWithDefender,
  onQueryCloudIntel,
  onTrustFinding,
  onQuarantineFinding,
}: SecurityResultViewProps) {
  const { t } = useI18n()

  const findingCardProps = {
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
  }

  return (
    <div className="space-y-5">
      <ScanOverlay
        open={scanning}
        foundBytes={scanProgress?.scannedFiles ?? 0}
        stepTitle={
          scanProgress?.stage
            ? localizeSecurityStage(scanProgress.stage, t)
            : t('security.initEngine')
        }
        progressPct={scanPct}
        indeterminate
        currentPath={scanProgress?.currentPath}
        title={t('security.scanningTitle')}
        valueHint={t('security.scannedHint')}
        formatValue={(n) => `${Math.round(n)}`}
        onCancel={onCancelScan}
        cancelLabel={t('security.stop')}
        cancelling={cancelling}
      />

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          disabled={scanning}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {t('common.backHome')}
        </button>
        <div className="text-center min-w-0">
          <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">
            {scanning ? t('security.scanning') : t('security.resultTitle')}
          </h1>
          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
            {scanning
              ? scanProgress?.stage
                ? localizeSecurityStage(scanProgress.stage, t)
                : t('security.dualEngine')
              : report
                ? t('security.scannedItems', {
                    target: localizeSecurityText(report.targetLabel, t),
                    count: report.scannedFiles,
                  })
                : t('security.noResult')}
          </p>
        </div>
        {scanning ? (
          <button
            type="button"
            onClick={onCancelScan}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 text-white px-3.5 py-2 text-xs font-semibold hover:bg-rose-700 cursor-pointer"
          >
            <Square className="w-3 h-3" />
            {t('security.stop')}
          </button>
        ) : (
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-white px-3.5 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-50 cursor-pointer shadow-sm"
          >
            {t('security.rescan')}
          </button>
        )}
      </div>

      {!scanning && (
        <div className="rounded-2xl bg-white/90 overflow-hidden shadow-[0_6px_24px_-12px_rgba(37,99,235,0.14)]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50/80">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  ['findings', t('security.tabFindings', { count: report?.findings.length ?? 0 })],
                  [
                    'advisories',
                    t('security.tabAdvisories', { count: report?.advisories.length ?? 0 }),
                  ],
                  [
                    'assets',
                    t('security.tabAssets', {
                      count: report?.discoveredAiAssets.length ?? 0,
                    }),
                  ],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSetResultTab(key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                    resultTab === key
                      ? key === 'findings'
                        ? 'bg-rose-50 text-rose-700'
                        : key === 'advisories'
                          ? 'bg-sky-50 text-sky-700'
                          : 'bg-blue-50 text-blue-700'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {resultTab === 'findings' && report && report.findings.length > 0 && (
              <div className="flex items-center gap-1 text-[11px]">
                {(['all', 'critical', 'high', 'medium'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onSetSeverityFilter(lvl)}
                    className={`px-2 py-1 rounded-full cursor-pointer ${
                      severityFilter === lvl
                        ? 'bg-slate-900 text-white font-semibold'
                        : 'text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {lvl === 'all' ? t('common.all') : severityMeta[lvl].label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="p-4 space-y-3">
            {resultTab === 'findings' &&
              (!report ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  {t('security.notScannedYet')}
                </div>
              ) : filteredFindings.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto" />
                  <div className="text-sm font-semibold text-emerald-700">
                    {t('security.noThreats')}
                  </div>
                  <div className="text-xs text-slate-400">
                    {report.advisories.length > 0
                      ? t('security.moreAdvisories', { count: report.advisories.length })
                      : t('security.passedScan')}
                  </div>
                </div>
              ) : (
                filteredFindings.map((f) => (
                  <FindingCard key={f.id} finding={f} isAdvisory={false} {...findingCardProps} />
                ))
              ))}

            {resultTab === 'advisories' &&
              (!report || report.advisories.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  {t('security.noAdvisories')}
                </div>
              ) : (
                <>
                  <div className="rounded-xl bg-sky-50 px-3.5 py-2.5 text-xs text-sky-800">
                    {t('security.advisoriesHint')}
                  </div>
                  {report.advisories.map((adv) => (
                    <FindingCard key={adv.id} finding={adv} isAdvisory {...findingCardProps} />
                  ))}
                </>
              ))}

            {resultTab === 'assets' &&
              (!report || report.discoveredAiAssets.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  {t('security.noAssets')}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {report.discoveredAiAssets.map((asset) => (
                    <div
                      key={asset.path}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-slate-800">{asset.toolName}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700">
                            {assetKindLabels[asset.kind]}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatBytes(asset.sizeBytes)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                          {asset.path}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRevealFile(asset.path)}
                        className="text-xs px-2.5 py-1 rounded-full border border-slate-200 hover:bg-slate-50 shrink-0 cursor-pointer"
                      >
                        {t('common.locate')}
                      </button>
                    </div>
                  ))}
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}
