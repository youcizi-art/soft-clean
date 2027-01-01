import { useState } from 'react'
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  BadgeCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  EyeOff,
  FolderOpen,
  Globe,
  Info,
  Loader2,
  Shield,
  Sparkles,
} from 'lucide-react'
import type {
  CloudIntelResult,
  DefenderCheckResult,
  LlmReviewResult,
  ThreatCategory,
  ThreatFinding,
} from '../../types'
import { localizeFinding, localizeSecurityText, useI18n } from '../../i18n'
import type { ReviewModalPayload } from './ReviewDetailModal'
import type { SeverityMeta } from './types'

interface FindingCardProps {
  finding: ThreatFinding
  mode: 'threat' | 'suspicious' | 'advisory'
  severityMeta: SeverityMeta
  categoryLabels: Record<ThreatCategory, string>
  busyId: string | null
  defenderResults: Record<string, DefenderCheckResult>
  verifyingPath: string | null
  intelResults: Record<string, CloudIntelResult>
  queryingIntelId: string | null
  llmResults: Record<string, LlmReviewResult>
  reviewingLlmId: string | null
  onRevealFile: (path: string) => void
  onVerifyWithDefender: (finding: ThreatFinding) => void
  onQueryCloudIntel: (finding: ThreatFinding) => void
  onReviewFindingWithLlm: (finding: ThreatFinding) => void
  onOpenReviewModal: (payload: ReviewModalPayload) => void
  onDismissFinding: (findingId: string) => void
  onTrustFinding: (finding: ThreatFinding) => void
  onQuarantineFinding: (finding: ThreatFinding) => void
}

/**
 * 精简分层安全体检结果卡片：
 * - 左侧状态色条 + 醒目文件名/规则名 + 可点击复核结论胶囊
 * - 1~2 行核心摘要 + 默认收起的「证据与建议」折叠抽屉（避免文字堆积）
 * - 左右分组操作栏：左侧「复核工具」，右侧「忽略/信任/隔离」
 */
export function FindingCard({
  finding,
  mode,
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
  onOpenReviewModal,
  onDismissFinding,
  onTrustFinding,
  onQuarantineFinding,
}: FindingCardProps) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)

  const isAdvisory = mode === 'advisory'
  const isSuspicious = mode === 'suspicious'
  const sev = severityMeta[finding.severity]
  const isBusy = busyId === finding.id
  const isOfficial = finding.trustTier === 'official_builtin'
  const defenderRes = defenderResults[finding.filePath]
  const isVerifying = verifyingPath === finding.filePath
  const intelRes = intelResults[finding.id]
  const isQueryingIntel = queryingIntelId === finding.id
  const llmRes = llmResults[finding.id]
  const isReviewingLlm = reviewingLlmId === finding.id
  const LF = localizeFinding(finding, t)

  const accentBar = isAdvisory
    ? 'bg-sky-400'
    : isSuspicious
      ? 'bg-amber-400'
      : finding.severity === 'critical'
        ? 'bg-rose-500'
        : 'bg-orange-500'

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/75 bg-white shadow-[0_2px_12px_-6px_rgba(15,23,42,0.08)] hover:border-slate-300/90 transition-colors">
      {/* 左侧状态色条 */}
      <span className={`absolute inset-y-0 left-0 w-1 ${accentBar}`} />

      <div className="pl-5 pr-4 py-3.5 space-y-2.5">
        {/* 第一层：文件名 + 风险/复核结论胶囊 */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              {isAdvisory ? (
                <Info className="w-4 h-4 text-sky-500 shrink-0" />
              ) : finding.severity === 'critical' && !isSuspicious ? (
                <AlertOctagon className="w-4 h-4 text-rose-500 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              )}
              <span className="text-sm font-extrabold text-slate-900 truncate max-w-[260px]" title={finding.fileName}>
                {finding.fileName}
              </span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${sev.cls}`}>
                {sev.label}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                {categoryLabels[finding.category]}
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                {finding.confidence}%
              </span>
              {isOfficial && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                  {t('security.officialBuiltin')}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-700 font-semibold">
              <span className="truncate">{LF.ruleName}</span>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 min-w-0">
              <span className="font-mono truncate" title={finding.filePath}>
                {finding.filePath}
              </span>
              <button
                type="button"
                onClick={() => onRevealFile(finding.filePath)}
                title={t('security.locateFile')}
                className="p-0.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 右上角：已完成的复核结果胶囊（点击随时重开详情弹窗） */}
          {(llmRes || intelRes || defenderRes) && (
            <div className="flex flex-col items-end gap-1 shrink-0">
              {llmRes && (
                <button
                  type="button"
                  onClick={() => onOpenReviewModal({ kind: 'llm', finding, result: llmRes })}
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border cursor-pointer ${
                    llmRes.verdict === 'benign'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      : llmRes.verdict === 'malicious'
                        ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                        : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  {llmRes.verdict === 'benign'
                    ? t('security.capsuleAiBenign', { confidence: llmRes.confidence })
                    : llmRes.verdict === 'malicious'
                      ? t('security.capsuleAiMalicious', { confidence: llmRes.confidence })
                      : t('security.capsuleAiSuspicious', { confidence: llmRes.confidence })}
                </button>
              )}
              {intelRes && (
                <button
                  type="button"
                  onClick={() => onOpenReviewModal({ kind: 'intel', finding, result: intelRes })}
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border cursor-pointer ${
                    intelRes.hashMatched || intelRes.iocMatched
                      ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                      : intelRes.consensusBenign
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100'
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  {intelRes.hashMatched || intelRes.iocMatched
                    ? t('security.capsuleIntelMalicious')
                    : intelRes.consensusBenign
                      ? t('security.capsuleIntelBenign')
                      : t('security.capsuleIntelUnknown')}
                </button>
              )}
              {defenderRes && (
                <button
                  type="button"
                  onClick={() => onOpenReviewModal({ kind: 'defender', finding, result: defenderRes })}
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border cursor-pointer ${
                    defenderRes.clean
                      ? 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                  }`}
                >
                  <Shield className="w-3 h-3" />
                  {defenderRes.clean
                    ? t('security.capsuleDefenderClean')
                    : t('security.capsuleDefenderThreat')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 第二层：精炼摘要 + 折叠技术证据抽屉 */}
        <div className="space-y-1.5">
          <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">{LF.summary}</p>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {expanded ? t('security.hideEvidence') : t('security.showEvidence')}
          </button>

          {expanded && (
            <div className="rounded-xl bg-slate-50/90 border border-slate-100 p-3 space-y-2 mt-1">
              {finding.evidence && (
                <pre className="text-[11px] font-mono text-slate-600 overflow-x-auto whitespace-pre-wrap break-all">
                  {localizeSecurityText(finding.evidence, t)}
                </pre>
              )}
              <div className="text-[11px] text-emerald-700 flex items-start gap-1.5 pt-1 border-t border-slate-200/70">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{t('security.recommendation', { text: LF.recommendation })}</span>
              </div>
            </div>
          )}
        </div>

        {/* 第三层：左右分组操作栏（左侧复核工具，右侧处置动作） */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={isBusy || isReviewingLlm}
              onClick={() => onReviewFindingWithLlm(finding)}
              title={t('security.aiReviewTitle')}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors"
            >
              {isReviewingLlm ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
              {isReviewingLlm ? t('security.aiReviewing') : t('security.aiReview')}
            </button>
            <button
              type="button"
              disabled={isBusy || isQueryingIntel}
              onClick={() => onQueryCloudIntel(finding)}
              title={t('security.intelTitle')}
              className="inline-flex items-center gap-1 rounded-full bg-violet-50 text-violet-700 hover:bg-violet-100 disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors"
            >
              {isQueryingIntel ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Globe className="w-3 h-3" />
              )}
              {isQueryingIntel ? t('security.cloudQueryingShort') : t('security.cloudIntelShort')}
            </button>
            {!isAdvisory && (
              <button
                type="button"
                disabled={isBusy || isVerifying}
                onClick={() => onVerifyWithDefender(finding)}
                className="inline-flex items-center gap-1 rounded-full bg-sky-50 text-sky-700 hover:bg-sky-100 disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors"
              >
                {isVerifying ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Shield className="w-3 h-3" />
                )}
                {isVerifying ? t('security.defenderVerifyingShort') : t('security.defenderShort')}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onDismissFinding(finding.id)}
              title={t('security.dismissTitle')}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <EyeOff className="w-3 h-3" />
              {t('security.dismiss')}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onTrustFinding(finding)}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors"
            >
              <BadgeCheck className="w-3 h-3" />
              {t('security.trustShort')}
            </button>
            {!isAdvisory && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onQuarantineFinding(finding)}
                className={
                  isSuspicious
                    ? 'inline-flex items-center gap-1 rounded-full border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors'
                    : 'inline-flex items-center gap-1 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white px-3 py-1 text-[11px] font-semibold cursor-pointer transition-colors'
                }
              >
                <Archive className="w-3 h-3" />
                {isSuspicious ? t('security.quarantineConfirm') : t('security.quarantine')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
