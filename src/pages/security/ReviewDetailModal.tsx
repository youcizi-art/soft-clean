import { AnimatePresence, motion } from 'motion/react'
import {
  AlertOctagon,
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  EyeOff,
  Globe,
  Shield,
  Sparkles,
  X,
} from 'lucide-react'
import type {
  CloudIntelResult,
  DefenderCheckResult,
  IntelSourceCheck,
  LlmReviewResult,
  ThreatFinding,
} from '../../types'
import { localizeSecurityText, useI18n } from '../../i18n'

export type ReviewModalPayload =
  | { kind: 'intel'; finding: ThreatFinding; result?: CloudIntelResult; error?: string }
  | { kind: 'llm'; finding: ThreatFinding; result?: LlmReviewResult; error?: string }
  | { kind: 'defender'; finding: ThreatFinding; result?: DefenderCheckResult; error?: string }

interface ReviewDetailModalProps {
  payload: ReviewModalPayload | null
  onClose: () => void
  onOpenIntelConfig?: () => void
  onDismissFinding: (findingId: string) => void
  onTrustFinding: (finding: ThreatFinding) => void
}

const PROVIDER_LABELS: Record<string, string> = {
  malwarebazaar: 'MalwareBazaar',
  threatfox: 'ThreatFox',
  virustotal: 'VirusTotal (v3)',
  hybrid_analysis: 'Hybrid Analysis (v2)',
}

/**
 * 云端情报 / AI 语义复核 / Defender 复核持久化结果弹窗
 * NOTE: 不自动消失，需用户阅读完毕后手动点击关闭按钮，避免关键排误信息一闪而过
 */
export function ReviewDetailModal({
  payload,
  onClose,
  onOpenIntelConfig,
  onDismissFinding,
  onTrustFinding,
}: ReviewDetailModalProps) {
  const { t } = useI18n()

  const formatSourceStatus = (src: IntelSourceCheck): { text: string; cls: string } => {
    switch (src.status) {
      case 'malicious': {
        const extra =
          src.provider === 'virustotal' && src.totalCount != null
            ? ` · ${t('security.reviewModal.vtRatio', {
                mal: src.maliciousCount ?? 0,
                total: src.totalCount,
              })}`
            : src.provider === 'hybrid_analysis' && src.verdictRaw
              ? ` · ${
                  src.threatScore != null
                    ? t('security.reviewModal.haScore', {
                        verdict: src.verdictRaw,
                        score: src.threatScore,
                      })
                    : src.verdictRaw
                }`
              : src.detailRaw
                ? ` · ${src.detailRaw}`
                : ''
        return {
          text: `${t('security.reviewModal.statusMalicious')}${extra}`,
          cls: 'text-rose-700 font-semibold',
        }
      }
      case 'benign': {
        const extra =
          src.provider === 'virustotal' && src.totalCount != null
            ? ` · ${t('security.reviewModal.vtRatio', {
                mal: src.maliciousCount ?? 0,
                total: src.totalCount,
              })}`
            : src.provider === 'hybrid_analysis' && src.verdictRaw
              ? ` · ${
                  src.threatScore != null
                    ? t('security.reviewModal.haScore', {
                        verdict: src.verdictRaw,
                        score: src.threatScore,
                      })
                    : src.verdictRaw
                }`
              : ''
        return {
          text: `${t('security.reviewModal.statusBenign')}${extra}`,
          cls: 'text-emerald-700 font-semibold',
        }
      }
      case 'low_consensus': {
        const extra =
          src.provider === 'virustotal' && src.totalCount != null
            ? ` (${t('security.reviewModal.vtRatio', {
                mal: src.maliciousCount ?? 0,
                total: src.totalCount,
              })})`
            : ''
        return {
          text: `${t('security.reviewModal.statusLowConsensus')}${extra}`,
          cls: 'text-amber-700 font-semibold',
        }
      }
      case 'not_found':
        return { text: t('security.reviewModal.statusNotFound'), cls: 'text-slate-500' }
      case 'not_configured':
        return { text: t('security.reviewModal.statusNotConfigured'), cls: 'text-slate-400' }
      case 'skipped':
        return { text: t('security.reviewModal.statusSkipped'), cls: 'text-slate-400' }
      case 'auth_error':
        return { text: t('security.reviewModal.statusAuthError'), cls: 'text-rose-600' }
      case 'rate_limited':
        return { text: t('security.reviewModal.statusRateLimited'), cls: 'text-amber-600' }
      default:
        return {
          text: t('security.reviewModal.statusError', { detail: src.detailRaw || 'network' }),
          cls: 'text-rose-600',
        }
    }
  }

  const renderContent = (p: ReviewModalPayload) => {
    if (p.error) {
      return {
        tone: 'error' as const,
        headerTitle:
          p.kind === 'llm'
            ? t('security.reviewModal.llmFailed')
            : p.kind === 'intel'
              ? t('security.reviewModal.intelFailed')
              : t('security.reviewModal.defenderFailed'),
        badge: t('security.reviewModal.failedBadge'),
        summary: p.error,
        details: [] as { label: string; value: string }[],
        suggestSafe: false,
      }
    }

    if (p.kind === 'llm' && p.result) {
      const r = p.result
      const tone =
        r.verdict === 'malicious'
          ? ('danger' as const)
          : r.verdict === 'benign'
            ? ('benign' as const)
            : ('warn' as const)
      return {
        tone,
        headerTitle: t('security.reviewModal.llmTitle'),
        badge:
          r.verdict === 'malicious'
            ? t('security.reviewModal.llmBadgeMalicious', { confidence: r.confidence })
            : r.verdict === 'benign'
              ? t('security.reviewModal.llmBadgeBenign', { confidence: r.confidence })
              : t('security.reviewModal.llmBadgeSuspicious', { confidence: r.confidence }),
        summary: r.summary,
        details: [
          { label: t('security.reviewModal.labelReason'), value: r.reason },
          { label: t('security.reviewModal.labelModel'), value: r.modelUsed },
          {
            label: t('security.reviewModal.labelPrivacy'),
            value: t('security.reviewModal.llmPrivacyNote'),
          },
        ],
        suggestSafe: r.verdict === 'benign',
      }
    }

    if (p.kind === 'intel' && p.result) {
      const r = p.result
      const isMal = r.hashMatched || r.iocMatched
      const tone = isMal
        ? ('danger' as const)
        : r.consensusBenign
          ? ('benign' as const)
          : ('warn' as const)
      const details: { label: string; value: string }[] = []
      if (r.malwareFamily) {
        details.push({ label: t('security.reviewModal.labelFamily'), value: r.malwareFamily })
      }
      if (r.iocQueried) {
        details.push({
          label: t('security.reviewModal.labelIoc'),
          value: r.iocMatched
            ? t('security.reviewModal.iocMatched', {
                host: r.iocQueried,
                malware: r.iocMalware || t('security.reviewModal.iocDefaultMalware'),
              })
            : t('security.reviewModal.iocUnknown', { host: r.iocQueried }),
        })
      }
      details.push({ label: t('security.reviewModal.labelSha256'), value: r.queriedHash })
      const summary = isMal
        ? t('security.reviewModal.intelVerdictMalicious')
        : r.consensusBenign
          ? t('security.reviewModal.intelVerdictBenign')
          : t('security.reviewModal.intelVerdictUnknown')
      return {
        tone,
        headerTitle: t('security.reviewModal.intelTitle'),
        badge: isMal
          ? t('security.reviewModal.intelBadgeMalicious')
          : r.consensusBenign
            ? t('security.reviewModal.intelBadgeBenign')
            : t('security.reviewModal.intelBadgeUnknown'),
        summary,
        sources: r.sources ?? [],
        details,
        suggestSafe: Boolean(r.consensusBenign),
      }
    }

    if (p.kind === 'defender' && p.result) {
      const r = p.result
      return {
        tone: r.clean ? ('benign' as const) : ('danger' as const),
        headerTitle: t('security.reviewModal.defenderTitle'),
        badge: r.clean
          ? t('security.reviewModal.defenderBadgeClean')
          : t('security.reviewModal.defenderBadgeThreat'),
        summary: localizeSecurityText(r.verdict, t),
        details: [
          {
            label: t('security.reviewModal.labelEngineDetail'),
            value: localizeSecurityText(r.detail, t),
          },
        ],
        suggestSafe: r.clean,
      }
    }

    return null
  }

  const info = payload ? renderContent(payload) : null

  const toneStyle =
    info?.tone === 'danger'
      ? {
          iconBg: 'bg-rose-50 text-rose-600',
          banner: 'bg-rose-50 border-rose-200 text-rose-800',
          badge: 'bg-rose-600 text-white',
        }
      : info?.tone === 'benign'
        ? {
            iconBg: 'bg-emerald-50 text-emerald-600',
            banner: 'bg-emerald-50 border-emerald-200 text-emerald-800',
            badge: 'bg-emerald-600 text-white',
          }
        : info?.tone === 'error'
          ? {
              iconBg: 'bg-slate-100 text-slate-600',
              banner: 'bg-slate-50 border-slate-200 text-slate-700',
              badge: 'bg-slate-600 text-white',
            }
          : {
              iconBg: 'bg-amber-50 text-amber-600',
              banner: 'bg-amber-50 border-amber-200 text-amber-900',
              badge: 'bg-amber-500 text-white',
            }

  return (
    <AnimatePresence>
      {payload && info && (
        <motion.div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={info.headerTitle}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            className="w-full max-w-lg rounded-3xl border border-white/90 bg-white p-6 shadow-2xl space-y-4"
          >
            {/* 弹窗头部 */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${toneStyle.iconBg}`}
                >
                  {payload.kind === 'llm' ? (
                    <Sparkles className="w-5 h-5" />
                  ) : payload.kind === 'intel' ? (
                    <Globe className="w-5 h-5" />
                  ) : (
                    <Shield className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-900">{info.headerTitle}</h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5" title={payload.finding.filePath}>
                    {payload.finding.fileName} · {payload.finding.ruleId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('security.reviewModal.closeAria')}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 核心裁决卡片 */}
            <div className={`rounded-2xl border p-4 space-y-2 ${toneStyle.banner}`}>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${toneStyle.badge}`}>
                  {info.badge}
                </span>
                {info.tone === 'danger' ? (
                  <AlertOctagon className="w-4 h-4 shrink-0" />
                ) : info.tone === 'benign' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
              </div>
              <div className="text-sm font-bold leading-snug">{info.summary}</div>
            </div>

            {/* 四引擎逐项查询状态（仅云端多源情报模式展示） */}
            {'sources' in info && info.sources && info.sources.length > 0 && (
              <div className="rounded-2xl bg-slate-50/90 border border-slate-100 divide-y divide-slate-100">
                <div className="px-3.5 py-2 text-[11px] font-bold text-slate-500">
                  {t('security.reviewModal.intelSourcesTitle')}
                </div>
                {info.sources.map((src) => {
                  const st = formatSourceStatus(src)
                  return (
                    <div
                      key={src.provider}
                      className="px-3.5 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-slate-700 shrink-0">
                        {PROVIDER_LABELS[src.provider] ?? src.provider}
                      </span>
                      <div className="flex items-center gap-2 min-w-0 justify-end">
                        <span className={`text-right truncate ${st.cls}`} title={st.text}>
                          {st.text}
                        </span>
                        {src.status === 'not_configured' && onOpenIntelConfig && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose()
                              onOpenIntelConfig()
                            }}
                            className="shrink-0 rounded-full bg-violet-100 text-violet-700 hover:bg-violet-200 px-2.5 py-0.5 text-[10px] font-bold cursor-pointer"
                          >
                            {t('security.reviewModal.goConfigure')}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* 分项明细 */}
            {info.details.length > 0 && (
              <div className="rounded-2xl bg-slate-50/90 border border-slate-100 divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {info.details.map((row) => (
                  <div key={row.label} className="px-3.5 py-2.5 text-xs space-y-0.5">
                    <div className="text-[11px] font-semibold text-slate-400">{row.label}</div>
                    <div className="text-slate-700 leading-relaxed break-all">{row.value}</div>
                  </div>
                ))}
              </div>
            )}

            {/* 底部手动关闭与快捷处置 */}
            <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
              <div className="flex items-center gap-2">
                {info.suggestSafe && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onDismissFinding(payload.finding.id)
                        onClose()
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      {t('security.reviewModal.dismissThis')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onTrustFinding(payload.finding)
                        onClose()
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                      <BadgeCheck className="w-3.5 h-3.5" />
                      {t('security.reviewModal.trustThis')}
                    </button>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer ml-auto"
              >
                {t('security.reviewModal.gotIt')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
