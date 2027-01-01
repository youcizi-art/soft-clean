import { ArrowLeft, Play, ShieldCheck, Square, Trash2 } from 'lucide-react'
import type {
  AiAssetKind,
  CloudIntelResult,
  DefenderCheckResult,
  LlmReviewResult,
  SecurityCheckpointSummary,
  SecurityScanProgress,
  SecurityScanReport,
  ThreatCategory,
  ThreatFinding,
  ThreatSeverity,
} from '../../types'
import { formatBytes } from '../../utils/format'
import { ScanOverlay } from '../../components/RadarScanner'
import { localizeSecurityStage, localizeSecurityText, useI18n } from '../../i18n'
import { FindingCard } from './FindingCard'
import { ReviewDetailModal, type ReviewModalPayload } from './ReviewDetailModal'
import type { ResultTab, SeverityMeta } from './types'

interface SecurityResultViewProps {
  scanning: boolean
  cancelling: boolean
  scanProgress: SecurityScanProgress | null
  scanPct: number
  report: SecurityScanReport | null
  checkpoint: SecurityCheckpointSummary | null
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
  llmResults: Record<string, LlmReviewResult>
  reviewingLlmId: string | null
  activeReviewModal: ReviewModalPayload | null
  onBackHome: () => void
  onResumeScan: () => void
  onClearCheckpoint: () => void
  onCancelScan: () => void
  onSetResultTab: (tab: ResultTab) => void
  onSetSeverityFilter: (filter: ThreatSeverity | 'all') => void
  onRevealFile: (path: string) => void
  onVerifyWithDefender: (finding: ThreatFinding) => void
  onQueryCloudIntel: (finding: ThreatFinding) => void
  onReviewFindingWithLlm: (finding: ThreatFinding) => void
  onOpenReviewModal: (payload: ReviewModalPayload | null) => void
  onOpenIntelConfig: () => void
  onDismissFinding: (findingId: string) => void
  onTrustFinding: (finding: ThreatFinding) => void
  onQuarantineFinding: (finding: ThreatFinding) => void
}

export function SecurityResultView({
  scanning,
  cancelling,
  scanProgress,
  scanPct,
  report,
  checkpoint,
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
  llmResults,
  reviewingLlmId,
  activeReviewModal,
  onBackHome,
  onResumeScan,
  onClearCheckpoint,
  onCancelScan,
  onSetResultTab,
  onSetSeverityFilter,
  onRevealFile,
  onVerifyWithDefender,
  onQueryCloudIntel,
  onReviewFindingWithLlm,
  onOpenReviewModal,
  onOpenIntelConfig,
  onDismissFinding,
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
    llmResults,
    reviewingLlmId,
    onRevealFile,
    onVerifyWithDefender,
    onQueryCloudIntel,
    onReviewFindingWithLlm,
    onOpenReviewModal: (p: ReviewModalPayload) => onOpenReviewModal(p),
    onDismissFinding,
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
          <div className="flex items-center gap-2">
            {(report?.resumable || (report?.cancelled && checkpoint)) && (
              <button
                type="button"
                onClick={onResumeScan}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white px-3.5 py-2 text-xs font-bold shadow-sm hover:from-amber-600 hover:to-orange-600 cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                {t('security.resumeScan')}
              </button>
            )}
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-white px-3.5 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-50 cursor-pointer shadow-sm"
            >
              {t('security.rescan')}
            </button>
          </div>
        )}
      </div>

      {!scanning && report?.cancelled && (report.resumable || checkpoint) && (
        <div className="rounded-2xl border border-amber-200/90 bg-amber-50/85 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="text-xs text-amber-900 font-medium">
            {t('security.interruptedNotice', { count: report.scannedFiles })}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResumeScan}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 text-white px-3.5 py-1.5 text-xs font-bold hover:bg-amber-600 cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              {t('security.resumeFromCheckpoint')}
            </button>
            <button
              type="button"
              onClick={onClearCheckpoint}
              title={t('security.abandonCheckpointTitle')}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100/70 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              {t('security.abandonCheckpoint')}
            </button>
          </div>
        </div>
      )}

      {!scanning && report && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            {
              label: t('security.kpiScanned'),
              value: report.scannedFiles.toLocaleString(),
              sub: t('security.kpiSkipped', { count: report.skippedFiles.toLocaleString() }),
              cls: 'text-slate-900',
            },
            {
              label: t('security.kpiThreats'),
              value: String(report.findings.length),
              sub:
                report.findings.length === 0
                  ? t('security.kpiNoHighRisk')
                  : t('security.kpiPriorityFix'),
              cls: report.findings.length > 0 ? 'text-rose-600' : 'text-emerald-600',
            },
            {
              label: t('security.kpiSuspicious'),
              value: String(report.suspicious?.length ?? 0),
              sub: t('security.kpiReviewFirst'),
              cls: (report.suspicious?.length ?? 0) > 0 ? 'text-amber-600' : 'text-slate-700',
            },
            {
              label: t('security.kpiAdvisories'),
              value: String(report.advisories.length),
              sub: t('security.kpiDuration', { sec: (report.durationMs / 1000).toFixed(1) }),
              cls: 'text-sky-600',
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-slate-200/70 bg-white/90 px-4 py-3 shadow-[0_2px_10px_-6px_rgba(15,23,42,0.06)]"
            >
              <div className="text-[11px] font-medium text-slate-400">{stat.label}</div>
              <div className={`text-xl font-black tabular-nums mt-0.5 ${stat.cls}`}>
                {stat.value}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 truncate">{stat.sub}</div>
            </div>
          ))}
        </div>
      )}

      {!scanning && (
        <div className="rounded-2xl bg-white/90 overflow-hidden shadow-[0_6px_24px_-12px_rgba(37,99,235,0.14)]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50/80">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  ['findings', t('security.tabFindings', { count: report?.findings.length ?? 0 })],
                  [
                    'suspicious',
                    t('security.tabSuspicious', { count: report?.suspicious?.length ?? 0 }),
                  ],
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
                        : key === 'suspicious'
                          ? 'bg-amber-50 text-amber-700'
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
                  <FindingCard key={f.id} finding={f} mode="threat" {...findingCardProps} />
                ))
              ))}

            {resultTab === 'suspicious' &&
              (!report || (report.suspicious?.length ?? 0) === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  {t('security.noSuspicious')}
                </div>
              ) : (
                <>
                  <div className="rounded-xl bg-amber-50 border border-amber-200/70 px-3.5 py-2.5 text-xs text-amber-900">
                    {t('security.suspiciousHint')}
                  </div>
                  {(report.suspicious ?? []).map((item) => (
                    <FindingCard
                      key={item.id}
                      finding={item}
                      mode="suspicious"
                      {...findingCardProps}
                    />
                  ))}
                </>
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
                    <FindingCard key={adv.id} finding={adv} mode="advisory" {...findingCardProps} />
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

      <ReviewDetailModal
        payload={activeReviewModal}
        onClose={() => onOpenReviewModal(null)}
        onOpenIntelConfig={onOpenIntelConfig}
        onDismissFinding={onDismissFinding}
        onTrustFinding={onTrustFinding}
      />
    </div>
  )
}
