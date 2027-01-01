import { motion } from 'motion/react'
import {
  Archive,
  BadgeCheck,
  Bot,
  ChevronRight,
  CloudDownload,
  FilePlus2,
  FolderOpen,
  FolderSearch,
  KeyRound,
  Play,
  RefreshCw,
  ShieldAlert,
  X,
  Zap,
} from 'lucide-react'
import type {
  IntelConfigStatus,
  LlmConfigStatus,
  QuarantineRecord,
  ScanMode,
  SecurityCheckpointSummary,
  SecurityEngineInfo,
  SecurityScanReport,
  WhitelistEntry,
} from '../../types'
import { ShimmerButton } from '../../components/MotionPrimitives'
import { Shield3DIcon } from '../../components/ModuleIcons'
import { useI18n } from '../../i18n'

interface SecurityHomeViewProps {
  engineInfo: SecurityEngineInfo | null
  quarantineRecords: QuarantineRecord[]
  whitelistEntries: WhitelistEntry[]
  updatingRules: boolean
  scanning: boolean
  customPath: string
  report: SecurityScanReport | null
  checkpoint: SecurityCheckpointSummary | null
  intelConfig: IntelConfigStatus | null
  llmConfig: LlmConfigStatus | null
  onUpdateCommunityRules: () => void
  onImportYara: () => void
  onOpenRulesDir: () => void
  onReloadRules: () => void
  onOpenIntelConfig: () => void
  onStartScan: (mode: ScanMode) => void
  onResumeScan: () => void
  onClearCheckpoint: () => void
  onPickDirectory: () => void
  onPickFile: () => void
  onOpenQuarantine: () => void
  onOpenWhitelist: () => void
  onOpenLastReport: () => void
}

export function SecurityHomeView({
  engineInfo,
  quarantineRecords,
  whitelistEntries,
  updatingRules,
  scanning,
  customPath,
  report,
  checkpoint,
  intelConfig,
  llmConfig,
  onUpdateCommunityRules,
  onImportYara,
  onOpenRulesDir,
  onReloadRules,
  onOpenIntelConfig,
  onStartScan,
  onResumeScan,
  onClearCheckpoint,
  onPickDirectory,
  onPickFile,
  onOpenQuarantine,
  onOpenWhitelist,
  onOpenLastReport,
}: SecurityHomeViewProps) {
  const { t } = useI18n()

  return (
    <div className="space-y-5">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
        <div className="space-y-3">
          <h1 className="text-[34px] font-black tracking-tight text-slate-900 leading-[1.18] italic">
            {t('security.hero.prefix')}
            <span className="bg-gradient-to-r from-orange-500 to-amber-500 bg-clip-text text-transparent">
              {t('security.hero.highlight1')}
            </span>
            <br />
            {t('security.hero.mid')}
            <span className="bg-gradient-to-r from-orange-500 to-amber-500 bg-clip-text text-transparent">
              {t('security.hero.highlight2')}
            </span>
            {t('security.hero.suffix')}
          </h1>
          <p className="text-sm text-slate-600 font-medium max-w-lg">{t('security.subtitle')}</p>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={updatingRules}
              onClick={onUpdateCommunityRules}
              className="text-xs px-3 py-1.5 rounded-full border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer font-medium"
              title={t('security.updateRulesTitle')}
            >
              <CloudDownload className="w-3.5 h-3.5" />
              {updatingRules ? t('security.updatingRules') : t('security.updateRules')}
            </button>
            <button
              type="button"
              onClick={onImportYara}
              className="text-xs px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              {t('security.importYar')}
            </button>
            <button
              type="button"
              onClick={onOpenRulesDir}
              className="text-xs px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {t('security.rulesDir')}
            </button>
            <button
              type="button"
              onClick={onReloadRules}
              className="text-xs px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t('security.reload')}
            </button>
            <button
              type="button"
              onClick={onOpenIntelConfig}
              className="text-xs px-3 py-1.5 rounded-full border border-violet-200 bg-violet-50/70 text-violet-700 hover:bg-violet-100/80 flex items-center gap-1.5 cursor-pointer font-medium"
              title={t('security.cloudConfigBtnTitle')}
            >
              <KeyRound className="w-3.5 h-3.5" />
              {t('security.cloudConfigBtn')}
              {(intelConfig?.hasVirustotalKey ||
                intelConfig?.hasHybridAnalysisKey ||
                llmConfig?.configured) && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              )}
            </button>
          </div>
        </div>
        <Shield3DIcon className="w-20 h-20 drop-shadow-sm shrink-0 hidden md:block" />
      </section>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          {
            label: t('security.statAiRules'),
            value:
              engineInfo?.aiRuleCount != null
                ? t('common.countUnit', { n: engineInfo.aiRuleCount })
                : t('common.dash'),
          },
          {
            label: t('security.statYaraRules'),
            value: engineInfo
              ? t('common.countUnit', {
                  n: engineInfo.yaraBuiltinRules + engineInfo.yaraCustomRules,
                })
              : t('common.dash'),
          },
          {
            label: t('security.statDefender'),
            value: engineInfo?.defenderAvailable ? t('common.ready') : t('common.unavailable'),
          },
          {
            label: t('security.statQuarantineWhitelist'),
            value: `${quarantineRecords.length} / ${whitelistEntries.length}`,
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-2xl bg-white/90 px-3.5 py-3 shadow-[0_4px_14px_-8px_rgba(37,99,235,0.12)]"
          >
            <div className="text-[11px] text-slate-500">{stat.label}</div>
            <div className="text-base font-bold text-slate-900 mt-0.5">{stat.value}</div>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <motion.div
          whileHover={{ y: -3 }}
          className="rounded-3xl bg-gradient-to-br from-[#efeeff] via-[#f4f3ff] to-[#e7e5ff] p-5 shadow-[0_10px_28px_-14px_rgba(99,102,241,0.35)] flex flex-col"
        >
          <div className="flex items-start justify-between">
            <div className="w-11 h-11 rounded-full bg-indigo-500/15 text-indigo-600 flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <span className="w-7 h-7 rounded-full bg-indigo-500/90 text-white flex items-center justify-center">
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">{t('security.aiAuditTitle')}</h2>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed flex-1">
            {t('security.aiAuditDesc')}
          </p>
          <ShimmerButton
            disabled={scanning}
            onClick={() => onStartScan('ai_audit')}
            className="mt-5 w-full rounded-full py-2.5 text-xs font-bold from-indigo-500 via-indigo-600 to-violet-600"
          >
            {t('security.aiAuditCta')}
          </ShimmerButton>
        </motion.div>

        <motion.div
          whileHover={{ y: -3 }}
          className="rounded-3xl bg-gradient-to-br from-[#e6faf6] via-[#effcf9] to-[#dcf7f0] p-5 shadow-[0_10px_28px_-14px_rgba(16,185,129,0.3)] flex flex-col"
        >
          <div className="flex items-start justify-between">
            <div className="w-11 h-11 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
              <Zap className="w-5 h-5" />
            </div>
            <span className="w-7 h-7 rounded-full bg-emerald-500/90 text-white flex items-center justify-center">
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">{t('security.quickTitle')}</h2>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed flex-1">
            {t('security.quickDesc')}
          </p>
          <ShimmerButton
            disabled={scanning}
            onClick={() => onStartScan('quick_malware')}
            variant="emerald"
            className="mt-5 w-full rounded-full py-2.5 text-xs font-bold"
          >
            {t('security.quickCta')}
          </ShimmerButton>
        </motion.div>

        <motion.div
          whileHover={{ y: -3 }}
          className="rounded-3xl bg-gradient-to-br from-[#fff3e6] via-[#fff7ef] to-[#ffebd6] p-5 shadow-[0_10px_28px_-14px_rgba(251,146,60,0.3)] flex flex-col"
        >
          <div className="flex items-start justify-between">
            <div className="w-11 h-11 rounded-full bg-orange-500/15 text-orange-600 flex items-center justify-center">
              <FolderSearch className="w-5 h-5" />
            </div>
            <span className="w-7 h-7 rounded-full bg-orange-400/90 text-white flex items-center justify-center">
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">{t('security.customTitle')}</h2>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed flex-1">
            {t('security.customDesc')}
          </p>
          {customPath && (
            <div className="mt-2 text-[11px] text-slate-500 truncate" title={customPath}>
              {t('security.lastPath', { path: customPath })}
            </div>
          )}
          <div className="mt-5 flex gap-2">
            <button
              type="button"
              disabled={scanning}
              onClick={onPickDirectory}
              className="flex-1 py-2.5 rounded-full bg-slate-900 text-white hover:opacity-90 disabled:opacity-50 text-xs font-semibold cursor-pointer"
            >
              {t('security.pickDir')}
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={onPickFile}
              className="flex-1 py-2.5 rounded-full border border-orange-200 bg-white text-orange-800 hover:bg-orange-50 disabled:opacity-50 text-xs font-semibold cursor-pointer"
            >
              {t('security.pickFile')}
            </button>
          </div>
        </motion.div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onOpenQuarantine}
          className="rounded-2xl bg-white/90 p-4 text-left cursor-pointer shadow-[0_4px_14px_-8px_rgba(37,99,235,0.12)] hover:shadow-md transition-shadow flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Archive className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold text-slate-900">{t('security.quarantineCard')}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {quarantineRecords.length > 0
                ? t('security.quarantineCount', { count: quarantineRecords.length })
                : t('security.quarantineEmpty')}
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={onOpenWhitelist}
          className="rounded-2xl bg-white/90 p-4 text-left cursor-pointer shadow-[0_4px_14px_-8px_rgba(37,99,235,0.12)] hover:shadow-md transition-shadow flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <BadgeCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold text-slate-900">{t('security.whitelistCard')}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {t('security.whitelistSummary', {
                builtin: engineInfo?.builtinAgentProfiles.length ?? 0,
                custom:
                  whitelistEntries.length > 0
                    ? t('security.whitelistCustom', { count: whitelistEntries.length })
                    : t('security.whitelistNone'),
              })}
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
      </section>

      {checkpoint && !scanning && (
        <div className="w-full rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50 via-orange-50/70 to-white p-4 shadow-[0_6px_20px_-10px_rgba(245,158,11,0.3)] flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
              <Play className="w-4 h-4 fill-current" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-slate-900">
                {t('security.checkpointBannerTitle')}
              </div>
              <div className="text-[11px] text-slate-600 truncate mt-0.5">
                {t('security.checkpointBannerMeta', {
                  target: checkpoint.targetLabel,
                  scanned: checkpoint.scannedFiles,
                  threats: checkpoint.threatsFound,
                  advisories: checkpoint.advisoriesFound,
                })}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResumeScan}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white px-4 py-2 text-xs font-bold shadow-sm hover:from-amber-600 hover:to-orange-600 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {t('security.resumeScan')}
            </button>
            <button
              type="button"
              onClick={onClearCheckpoint}
              title={t('security.clearCheckpointTitle')}
              className="p-2 rounded-full border border-slate-200 bg-white text-slate-400 hover:text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {report && !scanning && (
        <button
          type="button"
          onClick={onOpenLastReport}
          className="w-full rounded-2xl bg-gradient-to-r from-[#fff7ef] to-white p-4 text-left cursor-pointer shadow-[0_4px_14px_-8px_rgba(251,146,60,0.2)] hover:shadow-md transition-shadow flex items-center gap-3"
        >
          <ShieldAlert className="w-5 h-5 text-orange-500 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-slate-900">{t('security.lastReport')}</div>
            <div className="text-[11px] text-slate-500 truncate">
              {t('security.lastReportMeta', {
                target: report.targetLabel,
                threats: report.findings.length,
                advisories: report.advisories.length,
              })}
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
      )}
    </div>
  )
}
