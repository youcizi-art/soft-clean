import { useEffect, useMemo, useState } from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import type { ScanMode, ThreatSeverity } from '../../types'
import { useI18n } from '../../i18n'
import { useSecurityLabels } from './securityLabels'
import { IntelConfigModal } from './IntelConfigModal'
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
  checkpoint,
  intelConfig,
  savingIntelConfig,
  llmConfig,
  savingLlmConfig,
  llmResults,
  reviewingLlmId,
  activeReviewModal,
  busyId,
  onStartScan,
  onResumeScan,
  onClearCheckpoint,
  onSaveIntelConfig,
  onSaveLlmConfig,
  onReviewFindingWithLlm,
  onOpenReviewModal,
  onCancelScan,
  onReloadRules,
  onOpenRulesDir,
  onUpdateCommunityRules,
  onImportLocalYara,
  onQuarantineFinding,
  onDismissFinding,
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
  const [intelModalOpen, setIntelModalOpen] = useState(false)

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

  const resumeAndEnter = () => {
    setResultTab('findings')
    setView('result')
    onResumeScan()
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
      <>
        <SecurityResultView
          scanning={scanning}
          cancelling={cancelling}
          scanProgress={scanProgress}
          scanPct={scanPct}
          report={report}
          checkpoint={checkpoint}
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
          llmResults={llmResults}
          reviewingLlmId={reviewingLlmId}
          activeReviewModal={activeReviewModal}
          onBackHome={() => setView('home')}
          onResumeScan={resumeAndEnter}
          onClearCheckpoint={onClearCheckpoint}
          onCancelScan={onCancelScan}
          onSetResultTab={setResultTab}
          onSetSeverityFilter={setSeverityFilter}
          onRevealFile={onRevealFile}
          onVerifyWithDefender={onVerifyWithDefender}
          onQueryCloudIntel={onQueryCloudIntel}
          onReviewFindingWithLlm={onReviewFindingWithLlm}
          onOpenReviewModal={onOpenReviewModal}
          onOpenIntelConfig={() => setIntelModalOpen(true)}
          onDismissFinding={onDismissFinding}
          onTrustFinding={onTrustFinding}
          onQuarantineFinding={onQuarantineFinding}
        />
        <IntelConfigModal
          open={intelModalOpen}
          config={intelConfig}
          saving={savingIntelConfig}
          llmConfig={llmConfig}
          savingLlm={savingLlmConfig}
          onClose={() => setIntelModalOpen(false)}
          onSave={onSaveIntelConfig}
          onSaveLlm={onSaveLlmConfig}
        />
      </>
    )
  }

  return (
    <>
      <SecurityHomeView
        engineInfo={engineInfo}
        quarantineRecords={quarantineRecords}
        whitelistEntries={whitelistEntries}
        updatingRules={updatingRules}
        scanning={scanning}
        customPath={customPath}
        report={report}
        checkpoint={checkpoint}
        intelConfig={intelConfig}
        llmConfig={llmConfig}
        onUpdateCommunityRules={onUpdateCommunityRules}
        onImportYara={() => void handleImportYara()}
        onOpenRulesDir={onOpenRulesDir}
        onReloadRules={onReloadRules}
        onOpenIntelConfig={() => setIntelModalOpen(true)}
        onStartScan={(mode) => startAndEnter(mode)}
        onResumeScan={resumeAndEnter}
        onClearCheckpoint={onClearCheckpoint}
        onPickDirectory={() => void handlePickDirectory()}
        onPickFile={() => void handlePickFile()}
        onOpenQuarantine={() => setView('quarantine')}
        onOpenWhitelist={() => setView('whitelist')}
        onOpenLastReport={() => setView('result')}
      />
      <IntelConfigModal
        open={intelModalOpen}
        config={intelConfig}
        saving={savingIntelConfig}
        llmConfig={llmConfig}
        savingLlm={savingLlmConfig}
        onClose={() => setIntelModalOpen(false)}
        onSave={onSaveIntelConfig}
        onSaveLlm={onSaveLlmConfig}
      />
    </>
  )
}
