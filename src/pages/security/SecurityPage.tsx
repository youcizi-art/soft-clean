import { useEffect, useMemo, useState } from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import type { ScanMode, ThreatSeverity } from '../../types'
import { useI18n } from '../../i18n'
import { useSecurityLabels } from './securityLabels'
import { SecurityHomeView } from './SecurityHomeView'
import { SecurityQuarantineView } from './SecurityQuarantineView'
import { SecurityResultView } from './SecurityResultView'
import { SecurityWhitelistView } from './SecurityWhitelistView'
import type { ResultTab, SecurityPageProps, SecurityView } from './types'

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
  cancelling,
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
  const { t } = useI18n()
  const { severityMeta, categoryLabels, assetKindLabels } = useSecurityLabels()
  const [view, setView] = useState<SecurityView>('home')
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
    const selected = await open({
      directory: true,
      multiple: false,
      title: t('security.pickDirTitle'),
    })
    if (typeof selected === 'string') {
      setCustomPath(selected)
      startAndEnter('custom_path', selected)
    }
  }

  const handlePickFile = async () => {
    const selected = await open({
      directory: false,
      multiple: false,
      title: t('security.pickFileTitle'),
    })
    if (typeof selected === 'string') {
      setCustomPath(selected)
      startAndEnter('custom_path', selected)
    }
  }

  const handleImportYara = async () => {
    const selected = await open({
      directory: false,
      multiple: false,
      title: t('security.importYaraTitle'),
      filters: [{ name: t('security.yaraFilterName'), extensions: ['yar', 'yara'] }],
    })
    if (typeof selected === 'string') {
      onImportLocalYara(selected)
    }
  }

  if (view === 'quarantine') {
    return (
      <SecurityQuarantineView
        quarantineRecords={quarantineRecords}
        severityMeta={severityMeta}
        busyId={busyId}
        onBack={() => setView('home')}
        onRestoreQuarantine={onRestoreQuarantine}
        onDeleteQuarantine={onDeleteQuarantine}
      />
    )
  }

  if (view === 'whitelist') {
    return (
      <SecurityWhitelistView
        engineInfo={engineInfo}
        whitelistEntries={whitelistEntries}
        busyId={busyId}
        onBack={() => setView('home')}
        onRemoveWhitelist={onRemoveWhitelist}
      />
    )
  }

  if (view === 'result') {
    return (
      <SecurityResultView
        scanning={scanning}
        cancelling={cancelling}
        scanProgress={scanProgress}
        scanPct={scanPct}
        report={report}
        resultTab={resultTab}
        severityFilter={severityFilter}
        filteredFindings={filteredFindings}
        severityMeta={severityMeta}
        categoryLabels={categoryLabels}
        assetKindLabels={assetKindLabels}
        busyId={busyId}
        defenderResults={defenderResults}
        verifyingPath={verifyingPath}
        intelResults={intelResults}
        queryingIntelId={queryingIntelId}
        onBackHome={() => setView('home')}
        onCancelScan={onCancelScan}
        onSetResultTab={setResultTab}
        onSetSeverityFilter={setSeverityFilter}
        onRevealFile={onRevealFile}
        onVerifyWithDefender={onVerifyWithDefender}
        onQueryCloudIntel={onQueryCloudIntel}
        onTrustFinding={onTrustFinding}
        onQuarantineFinding={onQuarantineFinding}
      />
    )
  }

  return (
    <SecurityHomeView
      engineInfo={engineInfo}
      quarantineRecords={quarantineRecords}
      whitelistEntries={whitelistEntries}
      updatingRules={updatingRules}
      scanning={scanning}
      customPath={customPath}
      report={report}
      onUpdateCommunityRules={onUpdateCommunityRules}
      onImportYara={() => void handleImportYara()}
      onOpenRulesDir={onOpenRulesDir}
      onReloadRules={onReloadRules}
      onStartScan={(mode) => startAndEnter(mode)}
      onPickDirectory={() => void handlePickDirectory()}
      onPickFile={() => void handlePickFile()}
      onOpenQuarantine={() => setView('quarantine')}
      onOpenWhitelist={() => setView('whitelist')}
      onOpenLastReport={() => setView('result')}
    />
  )
}
