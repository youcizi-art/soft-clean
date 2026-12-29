import { useEffect, useMemo, useState } from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import { motion } from 'motion/react'
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  ArrowLeft,
  BadgeCheck,
  Bot,
  CheckCircle2,
  ChevronRight,
  CloudDownload,
  FilePlus2,
  FolderOpen,
  FolderSearch,
  Globe,
  Info,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Zap,
} from 'lucide-react'
import type {
  AiAssetKind,
  CloudIntelResult,
  DefenderCheckResult,
  QuarantineRecord,
  ScanMode,
  SecurityEngineInfo,
  SecurityScanProgress,
  SecurityScanReport,
  ThreatCategory,
  ThreatFinding,
  ThreatSeverity,
  WhitelistEntry,
} from '../types'
import { formatBytes } from '../utils/format'
import { ShimmerButton } from '../components/MotionPrimitives'
import { ScanOverlay } from '../components/RadarScanner'
import { Shield3DIcon } from '../components/ModuleIcons'

interface SecurityPageProps {
  engineInfo: SecurityEngineInfo | null
  quarantineRecords: QuarantineRecord[]
  whitelistEntries: WhitelistEntry[]
  defenderResults: Record<string, DefenderCheckResult>
  verifyingPath: string | null
  intelResults: Record<string, CloudIntelResult>
  queryingIntelId: string | null
  updatingRules: boolean
  scanning: boolean
  scanProgress: SecurityScanProgress | null
  report: SecurityScanReport | null
  busyId: string | null
  onStartScan: (mode: ScanMode, customPath?: string) => void
  onCancelScan: () => void
  onReloadRules: () => void
  onOpenRulesDir: () => void
  onUpdateCommunityRules: () => void
  onImportLocalYara: (path: string) => void
  onQuarantineFinding: (finding: ThreatFinding) => void
  onTrustFinding: (finding: ThreatFinding) => void
  onRemoveWhitelist: (id: string) => void
  onVerifyWithDefender: (path: string) => void
  onQueryCloudIntel: (finding: ThreatFinding) => void
  onRestoreQuarantine: (id: string) => void
  onDeleteQuarantine: (id: string) => void
  onRevealFile: (path: string) => void
}

type View = 'home' | 'result' | 'quarantine' | 'whitelist'
type ResultTab = 'findings' | 'advisories' | 'assets'

const SEVERITY_META: Record<ThreatSeverity, { label: string; cls: string }> = {
  critical: { label: '严重', cls: 'bg-rose-500/15 text-rose-700 border-rose-500/30' },
  high: { label: '高危', cls: 'bg-orange-500/15 text-orange-700 border-orange-500/30' },
  medium: { label: '中危', cls: 'bg-amber-500/15 text-amber-700 border-amber-500/30' },
  low: { label: '提示', cls: 'bg-sky-500/15 text-sky-700 border-sky-500/30' },
}

const CATEGORY_LABELS: Record<ThreatCategory, string> = {
  prompt_injection: '提示词注入',
  unicode_steganography: 'Unicode 隐写',
  mcp_supply_chain: 'MCP 供应链',
  credential_exfiltration: '凭证外泄',
  ai_worm_persistence: 'AI 蠕虫持久化',
  malware_signature: '病毒木马特征',
}

const ASSET_KIND_LABELS: Record<AiAssetKind, string> = {
  agent_config: 'Agent 配置',
  mcp_config: 'MCP 配置',
  skill_file: 'Skill 文件',
  rule_file: '规则/提示词',
  hook_or_script: '脚本/Hook',
}

/**
 * 安全扫描：首页模块入口 + 体检结果子页（对齐空间清理交互）
 */
export function SecurityPage({
  engineInfo,
  quarantineRecords,
  whitelistEntries,
  defenderResults,
  verifyingPath,
  intelResults,
  queryingIntelId,
  updatingRules,
  scanning,
  scanProgress,
  report,
  busyId,
  onStartScan,
  onCancelScan,
  onReloadRules,
  onOpenRulesDir,
  onUpdateCommunityRules,
  onImportLocalYara,
  onQuarantineFinding,
  onTrustFinding,
  onRemoveWhitelist,
  onVerifyWithDefender,
  onQueryCloudIntel,
  onRestoreQuarantine,
  onDeleteQuarantine,
  onRevealFile,
}: SecurityPageProps) {
  const [view, setView] = useState<View>('home')
  const [resultTab, setResultTab] = useState<ResultTab>('findings')
  const [customPath, setCustomPath] = useState('')
  const [severityFilter, setSeverityFilter] = useState<ThreatSeverity | 'all'>('all')

  useEffect(() => {
    if (scanning) setView('result')
  }, [scanning])

  const filteredFindings = useMemo(() => {
    if (!report) return []
    if (severityFilter === 'all') return report.findings
    return report.findings.filter((f) => f.severity === severityFilter)
  }, [report, severityFilter])

  const scanPct =
    scanProgress && scanProgress.totalCandidates > 0
      ? Math.min(100, Math.round((scanProgress.scannedFiles / scanProgress.totalCandidates) * 100))
      : 12

  const startAndEnter = (mode: ScanMode, path?: string) => {
    setResultTab('findings')
    setView('result')
    onStartScan(mode, path)
  }

  const handlePickDirectory = async () => {
    const selected = await open({ directory: true, multiple: false, title: '选择要扫描的目录' })
    if (typeof selected === 'string') {
      setCustomPath(selected)
      startAndEnter('custom_path', selected)
    }
  }

  const handlePickFile = async () => {
    const selected = await open({ directory: false, multiple: false, title: '选择要扫描的单个文件' })
    if (typeof selected === 'string') {
      setCustomPath(selected)
      startAndEnter('custom_path', selected)
    }
  }

  const handleImportYara = async () => {
    const selected = await open({
      directory: false,
      multiple: false,
      title: '选择要导入的开源 YARA 规则文件（.yar / .yara）',
      filters: [{ name: 'YARA 规则', extensions: ['yar', 'yara'] }],
    })
    if (typeof selected === 'string') {
      onImportLocalYara(selected)
    }
  }

  const renderFindingCard = (finding: ThreatFinding, isAdvisory: boolean) => {
    const sev = SEVERITY_META[finding.severity]
    const isBusy = busyId === finding.id
    const isOfficial = finding.trustTier === 'official_builtin'
    const defenderRes = defenderResults[finding.filePath]
    const isVerifying = verifyingPath === finding.filePath
    const intelRes = intelResults[finding.id]
    const isQueryingIntel = queryingIntelId === finding.id

    return (
      <div
        key={finding.id}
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
                {CATEGORY_LABELS[finding.category]}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 font-mono">
                置信度 {finding.confidence}%
              </span>
              {isOfficial && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 font-medium">
                  官方内置目录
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
              {finding.ruleName}
            </div>
            <div className="text-[11px] font-mono text-slate-400 truncate">{finding.filePath}</div>
          </div>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">{finding.summary}</p>
        {finding.evidence && (
          <pre className="text-[11px] font-mono bg-slate-50 rounded-xl p-2.5 overflow-x-auto text-slate-600">
            {finding.evidence}
          </pre>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onRevealFile(finding.filePath)}
            className="text-xs px-2.5 py-1.5 rounded-full border border-slate-200 hover:bg-slate-50 cursor-pointer"
          >
            定位文件
          </button>
          {!isAdvisory && (
            <button
              type="button"
              disabled={isBusy || isVerifying}
              onClick={() => onVerifyWithDefender(finding.filePath)}
              className="text-xs px-2.5 py-1.5 rounded-full border border-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
            >
              {isVerifying ? 'Defender / AMSI 复核中…' : 'Defender / AMSI 复核'}
            </button>
          )}
          {!isAdvisory && (
            <button
              type="button"
              disabled={isBusy || isQueryingIntel}
              onClick={() => onQueryCloudIntel(finding)}
              title="仅发送 SHA-256 哈希与可疑域名至 MalwareBazaar / ThreatFox，绝不上传文件"
              className="text-xs px-2.5 py-1.5 rounded-full border border-violet-200 text-violet-700 hover:bg-violet-50 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              {isQueryingIntel ? '情报查询中…' : '云端情报复核'}
            </button>
          )}
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onTrustFinding(finding)}
            className="text-xs px-2.5 py-1.5 rounded-full border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
          >
            <BadgeCheck className="w-3.5 h-3.5" />
            信任此文件
          </button>
          {!isAdvisory && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onQuarantineFinding(finding)}
              className="text-xs px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-medium flex items-center gap-1 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              隔离
            </button>
          )}
        </div>

        {defenderRes && (
          <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <strong>{defenderRes.verdict}</strong>：{defenderRes.detail}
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
            <div className="font-semibold">{intelRes.verdict}</div>
            <div className="text-[11px] opacity-85 mt-0.5">{intelRes.detail}</div>
          </div>
        )}

        <div className="text-xs text-emerald-700 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>处置建议：{finding.recommendation}</span>
        </div>
      </div>
    )
  }

  // —— 隔离区子页 ——
  if (view === 'quarantine') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setView('home')}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          返回安全扫描
        </button>
        <h1 className="text-xl font-extrabold text-slate-900">安全隔离区</h1>
        <div className="space-y-3">
          {quarantineRecords.length === 0 ? (
            <div className="rounded-2xl bg-white/80 py-14 text-center text-xs text-slate-400 space-y-2">
              <Archive className="w-8 h-8 text-slate-300 mx-auto" />
              <div>隔离区为空</div>
            </div>
          ) : (
            quarantineRecords.map((rec) => {
              const sev = SEVERITY_META[rec.severity]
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
                    <div className="text-xs text-slate-500">原因：{rec.reason}</div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">
                      原路径：{rec.originalPath}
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
                      还原
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDeleteQuarantine(rec.id)}
                      className="text-xs px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      彻底销毁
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

  // —— 白名单子页 ——
  if (view === 'whitelist') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setView('home')}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          返回安全扫描
        </button>
        <h1 className="text-xl font-extrabold text-slate-900">信任白名单与内置 Agent 基线</h1>

        {engineInfo && engineInfo.builtinAgentProfiles.length > 0 && (
          <div className="rounded-2xl bg-white/95 p-4 space-y-3 shadow-[0_4px_16px_-8px_rgba(16,185,129,0.16)]">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  内置主流 Agent 行为基线（{engineInfo.builtinAgentProfiles.length} 款）
                </div>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  基线不是整目录放行：官方本体与内嵌静态资源（如 WASM/字体）不误报；但若超出域名基线、Base64 解码命中恶意载荷、或可执行文件数字签名被篡改，仍会立刻报高危威胁。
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
                  <div className="text-emerald-700 font-mono truncate mt-0.5" title={p.allowedDomains.join(', ')}>
                    域名：{p.allowedDomains.join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="text-sm font-bold text-slate-800 pt-1">
          用户自定义白名单（SHA-256 绑定，文件被篡改将自动失效）
        </div>
        <div className="space-y-3">
          {whitelistEntries.length === 0 ? (
            <div className="rounded-2xl bg-white/80 py-14 text-center text-xs text-slate-400 space-y-2">
              <BadgeCheck className="w-8 h-8 text-slate-300 mx-auto" />
              <div>信任白名单为空</div>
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
                      路径：{entry.filePath}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">
                      SHA-256：{entry.sha256}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRemoveWhitelist(entry.id)}
                    className="text-xs px-3 py-1.5 rounded-full border border-slate-300 hover:bg-slate-50 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    撤销信任
                  </button>
                </div>
              )
            })
          )}
        </div>
      </div>
    )
  }

  // —— 体检结果子页 ——
  if (view === 'result') {
    return (
      <div className="space-y-5">
        <ScanOverlay
          open={scanning}
          foundBytes={scanProgress?.scannedFiles ?? 0}
          stepTitle={scanProgress?.stage || '正在初始化安全引擎…'}
          progressPct={scanPct}
          title="正在安全体检"
          valueHint="已扫描"
          formatValue={(n) => `${Math.round(n)}`}
        />

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setView('home')}
            disabled={scanning}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer shadow-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回首页
          </button>
          <div className="text-center min-w-0">
            <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">
              {scanning ? '安全体检中' : '体检结果'}
            </h1>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {scanning
                ? scanProgress?.stage || '双引擎审计进行中'
                : report
                  ? `${report.targetLabel} · 已扫 ${report.scannedFiles} 项`
                  : '暂无结果'}
            </p>
          </div>
          {scanning ? (
            <button
              type="button"
              onClick={onCancelScan}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 text-white px-3.5 py-2 text-xs font-semibold hover:bg-rose-700 cursor-pointer"
            >
              <Square className="w-3 h-3" />
              停止
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setView('home')}
              className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-white px-3.5 py-2 text-xs font-semibold text-orange-700 hover:bg-orange-50 cursor-pointer shadow-sm"
            >
              再次体检
            </button>
          )}
        </div>

        {!scanning && (
          <div className="rounded-2xl bg-white/90 overflow-hidden shadow-[0_6px_24px_-12px_rgba(37,99,235,0.14)]">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50/80">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    ['findings', `高危威胁（${report?.findings.length ?? 0}）`],
                    ['advisories', `审查提示（${report?.advisories.length ?? 0}）`],
                    ['assets', `AI 资产（${report?.discoveredAiAssets.length ?? 0}）`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setResultTab(key)}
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
                      onClick={() => setSeverityFilter(lvl)}
                      className={`px-2 py-1 rounded-full cursor-pointer ${
                        severityFilter === lvl
                          ? 'bg-slate-900 text-white font-semibold'
                          : 'text-slate-500 hover:bg-slate-100'
                      }`}
                    >
                      {lvl === 'all' ? '全部' : SEVERITY_META[lvl].label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 space-y-3">
              {resultTab === 'findings' &&
                (!report ? (
                  <div className="py-12 text-center text-xs text-slate-400">尚未完成体检</div>
                ) : filteredFindings.length === 0 ? (
                  <div className="py-10 text-center space-y-2">
                    <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto" />
                    <div className="text-sm font-semibold text-emerald-700">未发现高危安全威胁</div>
                    <div className="text-xs text-slate-400">
                      {report.advisories.length > 0
                        ? `另有 ${report.advisories.length} 条审查提示可在对应标签查看`
                        : '本次扫描已通过 AI 审计与 YARA-X 检查'}
                    </div>
                  </div>
                ) : (
                  filteredFindings.map((f) => renderFindingCard(f, false))
                ))}

              {resultTab === 'advisories' &&
                (!report || report.advisories.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">暂无审查提示</div>
                ) : (
                  <>
                    <div className="rounded-xl bg-sky-50 px-3.5 py-2.5 text-xs text-sky-800">
                      以下为低风险或官方来源提示，默认不提供隔离，避免误删正常组件。
                    </div>
                    {report.advisories.map((adv) => renderFindingCard(adv, true))}
                  </>
                ))}

              {resultTab === 'assets' &&
                (!report || report.discoveredAiAssets.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    运行「AI 生态一键体检」后将展示本机 AI 资产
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
                              {ASSET_KIND_LABELS[asset.kind]}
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
                          定位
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

  // —— 首页：模块入口 ——
  return (
    <div className="space-y-5">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
        <div className="space-y-3">
          <h1 className="text-[34px] font-black tracking-tight text-slate-900 leading-[1.18] italic">
            安全
            <span className="bg-gradient-to-r from-orange-500 to-amber-500 bg-clip-text text-transparent">
              体检
            </span>
            <br />
            守护 AI 与
            <span className="bg-gradient-to-r from-orange-500 to-amber-500 bg-clip-text text-transparent">
              系统
            </span>
          </h1>
          <p className="text-sm text-slate-600 font-medium max-w-lg">
            选择下方体检模块开始扫描；高危威胁与审查提示将在结果页分离展示
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={updatingRules}
              onClick={onUpdateCommunityRules}
              className="text-xs px-3 py-1.5 rounded-full border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer font-medium"
              title="从 Neo23x0/signature-base 拉取精选开源 YARA 规则并经 YARA-X 校验后生效"
            >
              <CloudDownload className="w-3.5 h-3.5" />
              {updatingRules ? '正在拉取开源规则…' : '更新开源 YARA 规则'}
            </button>
            <button
              type="button"
              onClick={() => void handleImportYara()}
              className="text-xs px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              导入 .yar
            </button>
            <button
              type="button"
              onClick={onOpenRulesDir}
              className="text-xs px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              规则目录
            </button>
            <button
              type="button"
              onClick={onReloadRules}
              className="text-xs px-3 py-1.5 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              重载
            </button>
          </div>
        </div>
        <Shield3DIcon className="w-20 h-20 drop-shadow-sm shrink-0 hidden md:block" />
      </section>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'AI 审计规则', value: `${engineInfo?.aiRuleCount ?? '—'} 条` },
          {
            label: 'YARA-X 规则',
            value: engineInfo
              ? `${engineInfo.yaraBuiltinRules + engineInfo.yaraCustomRules} 条`
              : '—',
          },
          {
            label: 'Defender',
            value: engineInfo?.defenderAvailable ? '已就绪' : '不可用',
          },
          { label: '隔离 / 白名单', value: `${quarantineRecords.length} / ${whitelistEntries.length}` },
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
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">AI 生态一键体检</h2>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed flex-1">
            扫描 Claude / Cursor / Gemini / Codex / MCP / Skill，排除会话与扩展噪音。
          </p>
          <ShimmerButton
            disabled={scanning}
            onClick={() => startAndEnter('ai_audit')}
            className="mt-5 w-full rounded-full py-2.5 text-xs font-bold from-indigo-500 via-indigo-600 to-violet-600"
          >
            开始 AI 安全体检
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
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">高危目录快扫</h2>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed flex-1">
            YARA-X 快查下载目录、TEMP、启动项中的木马与恶意脚本。
          </p>
          <ShimmerButton
            disabled={scanning}
            onClick={() => startAndEnter('quick_malware')}
            variant="emerald"
            className="mt-5 w-full rounded-full py-2.5 text-xs font-bold"
          >
            开始高危目录快扫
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
          <h2 className="mt-4 text-lg font-extrabold text-slate-900">自定义查杀</h2>
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed flex-1">
            对指定目录或单文件执行双引擎深度检测，适合下载 Skill / MCP 前核查。
          </p>
          {customPath && (
            <div className="mt-2 text-[11px] text-slate-500 truncate" title={customPath}>
              上次：{customPath}
            </div>
          )}
          <div className="mt-5 flex gap-2">
            <button
              type="button"
              disabled={scanning}
              onClick={() => void handlePickDirectory()}
              className="flex-1 py-2.5 rounded-full bg-slate-900 text-white hover:opacity-90 disabled:opacity-50 text-xs font-semibold cursor-pointer"
            >
              选目录
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => void handlePickFile()}
              className="flex-1 py-2.5 rounded-full border border-orange-200 bg-white text-orange-800 hover:bg-orange-50 disabled:opacity-50 text-xs font-semibold cursor-pointer"
            >
              选文件
            </button>
          </div>
        </motion.div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setView('quarantine')}
          className="rounded-2xl bg-white/90 p-4 text-left cursor-pointer shadow-[0_4px_14px_-8px_rgba(37,99,235,0.12)] hover:shadow-md transition-shadow flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Archive className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold text-slate-900">安全隔离区</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {quarantineRecords.length > 0
                ? `${quarantineRecords.length} 个已隔离文件`
                : '暂无隔离文件'}
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={() => setView('whitelist')}
          className="rounded-2xl bg-white/90 p-4 text-left cursor-pointer shadow-[0_4px_14px_-8px_rgba(37,99,235,0.12)] hover:shadow-md transition-shadow flex items-center gap-3"
        >
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <BadgeCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold text-slate-900">信任白名单</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              内置 {engineInfo?.builtinAgentProfiles.length ?? 0} 款 Agent 基线 ·{' '}
              {whitelistEntries.length > 0
                ? `${whitelistEntries.length} 项 SHA-256 绑定`
                : '0 项自定义'}
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
      </section>

      {report && !scanning && (
        <button
          type="button"
          onClick={() => setView('result')}
          className="w-full rounded-2xl bg-gradient-to-r from-[#fff7ef] to-white p-4 text-left cursor-pointer shadow-[0_4px_14px_-8px_rgba(251,146,60,0.2)] hover:shadow-md transition-shadow flex items-center gap-3"
        >
          <ShieldAlert className="w-5 h-5 text-orange-500 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-slate-900">查看上次体检结果</div>
            <div className="text-[11px] text-slate-500 truncate">
              {report.targetLabel} · 威胁 {report.findings.length} · 提示 {report.advisories.length}
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400" />
        </button>
      )}
    </div>
  )
}
