import { useCallback, useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type {
  CloudIntelResult,
  DefenderCheckResult,
  IntelConfigStatus,
  LlmConfigStatus,
  LlmReviewResult,
  QuarantineRecord,
  RulesUpdateReport,
  ScanMode,
  SecurityCheckpointSummary,
  SecurityEngineInfo,
  SecurityScanProgress,
  SecurityScanReport,
  ThreatFinding,
  WhitelistEntry,
} from '../types'
import type { ReviewModalPayload } from '../pages/security/ReviewDetailModal'
import { localizeError, useI18n } from '../i18n'

interface UseSecurityScanOptions {
  onNotify: (msg: string) => void
}

/**
 * 安全扫描、白名单、Defender 复核与隔离区管理 Hook
 */
export function useSecurityScan({ onNotify }: UseSecurityScanOptions) {
  const { t, locale } = useI18n()
  const [engineInfo, setEngineInfo] = useState<SecurityEngineInfo | null>(null)
  const [quarantineRecords, setQuarantineRecords] = useState<QuarantineRecord[]>([])
  const [whitelistEntries, setWhitelistEntries] = useState<WhitelistEntry[]>([])
  const [defenderResults, setDefenderResults] = useState<Record<string, DefenderCheckResult>>({})
  const [verifyingPath, setVerifyingPath] = useState<string | null>(null)
  const [intelResults, setIntelResults] = useState<Record<string, CloudIntelResult>>({})
  const [queryingIntelId, setQueryingIntelId] = useState<string | null>(null)
  const [updatingRules, setUpdatingRules] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [scanProgress, setScanProgress] = useState<SecurityScanProgress | null>(null)
  const [report, setReport] = useState<SecurityScanReport | null>(null)
  const [checkpoint, setCheckpoint] = useState<SecurityCheckpointSummary | null>(null)
  const [intelConfig, setIntelConfig] = useState<IntelConfigStatus | null>(null)
  const [savingIntelConfig, setSavingIntelConfig] = useState(false)
  const [llmConfig, setLlmConfig] = useState<LlmConfigStatus | null>(null)
  const [savingLlmConfig, setSavingLlmConfig] = useState(false)
  const [llmResults, setLlmResults] = useState<Record<string, LlmReviewResult>>({})
  const [reviewingLlmId, setReviewingLlmId] = useState<string | null>(null)
  const [activeReviewModal, setActiveReviewModal] = useState<ReviewModalPayload | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const refreshSecurityMeta = useCallback(async () => {
    try {
      const [info, records, whitelist, cp, intelCfg, llmCfg] = await Promise.all([
        invoke<SecurityEngineInfo>('get_security_engine_info'),
        invoke<QuarantineRecord[]>('list_quarantine_records'),
        invoke<WhitelistEntry[]>('list_security_whitelist'),
        invoke<SecurityCheckpointSummary | null>('get_security_scan_checkpoint'),
        invoke<IntelConfigStatus>('get_intel_config_status'),
        invoke<LlmConfigStatus>('get_llm_config_status'),
      ])
      setEngineInfo(info)
      setQuarantineRecords(records)
      setWhitelistEntries(whitelist)
      setCheckpoint(cp)
      setIntelConfig(intelCfg)
      setLlmConfig(llmCfg)
    } catch (err) {
      onNotify(t('toast.security.engineLoadFailed', { error: localizeError(String(err), t) }))
    }
  }, [onNotify, t])

  useEffect(() => {
    void refreshSecurityMeta()
    const unlisten = listen<SecurityScanProgress>('security-scan-progress', (event) => {
      setScanProgress(event.payload)
    })
    return () => {
      void unlisten.then((fn) => fn())
    }
  }, [refreshSecurityMeta])

  const startScan = useCallback(
    async (mode: ScanMode, customPath?: string) => {
      setScanning(true)
      setCancelling(false)
      setScanProgress(null)
      try {
        const res = await invoke<SecurityScanReport>('start_security_scan', {
          mode,
          customPath: customPath ?? null,
        })
        setReport(res)
        if (res.cancelled) {
          onNotify(t('toast.security.cancelled'))
        } else if (res.findings.length === 0) {
          if (res.advisories.length > 0) {
            onNotify(
              t('toast.security.cleanWithAdvisories', {
                files: res.scannedFiles,
                count: res.advisories.length,
              }),
            )
          } else {
            onNotify(t('toast.security.clean', { files: res.scannedFiles }))
          }
        } else {
          onNotify(t('toast.security.threatsFound', { count: res.findings.length }))
        }
      } catch (err) {
        onNotify(t('toast.security.scanFailed', { error: localizeError(String(err), t) }))
      } finally {
        setScanning(false)
        setCancelling(false)
        setScanProgress(null)
        void invoke<SecurityCheckpointSummary | null>('get_security_scan_checkpoint')
          .then(setCheckpoint)
          .catch(() => {})
      }
    },
    [onNotify, t],
  )

  const resumeScan = useCallback(async () => {
    setScanning(true)
    setCancelling(false)
    setScanProgress(null)
    try {
      const res = await invoke<SecurityScanReport>('resume_security_scan')
      setReport(res)
      if (res.cancelled) {
        onNotify(t('toast.security.cancelled'))
      } else if (res.findings.length === 0) {
        if (res.advisories.length > 0) {
          onNotify(
            t('toast.security.cleanWithAdvisories', {
              files: res.scannedFiles,
              count: res.advisories.length,
            }),
          )
        } else {
          onNotify(t('toast.security.clean', { files: res.scannedFiles }))
        }
      } else {
        onNotify(t('toast.security.threatsFound', { count: res.findings.length }))
      }
    } catch (err) {
      onNotify(t('toast.security.scanFailed', { error: localizeError(String(err), t) }))
    } finally {
      setScanning(false)
      setCancelling(false)
      setScanProgress(null)
      void invoke<SecurityCheckpointSummary | null>('get_security_scan_checkpoint')
        .then(setCheckpoint)
        .catch(() => {})
    }
  }, [onNotify, t])

  const clearCheckpoint = useCallback(async () => {
    try {
      await invoke('clear_security_scan_checkpoint')
      setCheckpoint(null)
      setReport((prev) => (prev ? { ...prev, resumable: false } : prev))
      onNotify(t('toast.security.checkpointCleared'))
    } catch {
      onNotify(t('toast.security.checkpointClearFailed'))
    }
  }, [onNotify, t])

  const saveIntelConfig = useCallback(
    async (vtKey?: string, haKey?: string) => {
      setSavingIntelConfig(true)
      try {
        const next = await invoke<IntelConfigStatus>('save_intel_config', {
          virustotalApiKey: vtKey ?? null,
          hybridAnalysisApiKey: haKey ?? null,
        })
        setIntelConfig(next)
        onNotify(t('toast.security.intelConfigSaved'))
      } catch (err) {
        onNotify(
          t('toast.security.intelConfigSaveFailed', { error: localizeError(String(err), t) }),
        )
      } finally {
        setSavingIntelConfig(false)
      }
    },
    [onNotify, t],
  )

  const saveLlmConfig = useCallback(
    async (endpoint: string, model: string, apiKey?: string) => {
      setSavingLlmConfig(true)
      try {
        const next = await invoke<LlmConfigStatus>('save_llm_config', {
          endpoint,
          model,
          apiKey: apiKey ?? null,
        })
        setLlmConfig(next)
        onNotify(t('toast.security.llmConfigSaved'))
      } catch (err) {
        onNotify(t('toast.security.llmConfigSaveFailed', { error: localizeError(String(err), t) }))
      } finally {
        setSavingLlmConfig(false)
      }
    },
    [onNotify, t],
  )

  const reviewFindingWithLlm = useCallback(
    async (finding: ThreatFinding) => {
      setReviewingLlmId(finding.id)
      try {
        const res = await invoke<LlmReviewResult>('review_finding_with_llm', {
          filePath: finding.filePath,
          ruleId: finding.ruleId,
          ruleName: finding.ruleName,
          evidence: finding.evidence,
          lineNumber: finding.lineNumber ?? null,
          locale,
        })
        setLlmResults((prev) => ({ ...prev, [finding.id]: res }))
        setActiveReviewModal({ kind: 'llm', finding, result: res })
      } catch (err) {
        setActiveReviewModal({
          kind: 'llm',
          finding,
          error: localizeError(String(err), t),
        })
      } finally {
        setReviewingLlmId(null)
      }
    },
    [locale, t],
  )

  const cancelScan = useCallback(() => {
    setCancelling(true)
    void invoke('cancel_security_scan')
  }, [])

  const reloadRules = useCallback(async () => {
    try {
      const info = await invoke<SecurityEngineInfo>('reload_yara_rules')
      setEngineInfo(info)
      onNotify(
        t('toast.security.rulesReloaded', {
          builtin: info.yaraBuiltinRules,
          custom: info.yaraCustomRules,
        }),
      )
    } catch (err) {
      onNotify(t('toast.security.rulesReloadFailed', { error: localizeError(String(err), t) }))
    }
  }, [onNotify, t])

  const openRulesDir = useCallback(async () => {
    try {
      await invoke<string>('open_custom_rules_dir')
    } catch (err) {
      onNotify(t('toast.security.openRulesDirFailed', { error: localizeError(String(err), t) }))
    }
  }, [onNotify, t])

  const quarantineFinding = useCallback(
    async (finding: ThreatFinding) => {
      setBusyId(finding.id)
      try {
        await invoke<QuarantineRecord>('quarantine_threat_file', {
          path: finding.filePath,
          reason: `${finding.ruleId} ${finding.ruleName}`,
          severity: finding.severity,
        })
        const lower = finding.filePath.toLowerCase()
        setReport((prev) =>
          prev
            ? {
                ...prev,
                findings: prev.findings.filter((f) => f.filePath.toLowerCase() !== lower),
                suspicious: (prev.suspicious ?? []).filter(
                  (f) => f.filePath.toLowerCase() !== lower,
                ),
                advisories: prev.advisories.filter((f) => f.filePath.toLowerCase() !== lower),
              }
            : prev,
        )
        await refreshSecurityMeta()
        onNotify(t('toast.security.quarantined', { name: finding.fileName }))
      } catch (err) {
        onNotify(t('toast.security.quarantineFailed', { error: localizeError(String(err), t) }))
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta, t],
  )

  const dismissFinding = useCallback((findingId: string) => {
    setReport((prev) =>
      prev
        ? {
            ...prev,
            findings: prev.findings.filter((f) => f.id !== findingId),
            suspicious: (prev.suspicious ?? []).filter((f) => f.id !== findingId),
            advisories: prev.advisories.filter((f) => f.id !== findingId),
          }
        : prev,
    )
  }, [])

  const trustFinding = useCallback(
    async (finding: ThreatFinding) => {
      setBusyId(finding.id)
      try {
        await invoke<WhitelistEntry>('trust_security_file', {
          filePath: finding.filePath,
          sha256: finding.sha256,
          note: t('toast.security.trustNote', {
            ruleId: finding.ruleId,
            ruleName: finding.ruleName,
          }),
        })
        const lower = finding.filePath.toLowerCase()
        setReport((prev) =>
          prev
            ? {
                ...prev,
                whitelistedSkipped: prev.whitelistedSkipped + 1,
                findings: prev.findings.filter((f) => f.filePath.toLowerCase() !== lower),
                suspicious: (prev.suspicious ?? []).filter(
                  (f) => f.filePath.toLowerCase() !== lower,
                ),
                advisories: prev.advisories.filter((f) => f.filePath.toLowerCase() !== lower),
              }
            : prev,
        )
        await refreshSecurityMeta()
        onNotify(t('toast.security.trusted', { name: finding.fileName }))
      } catch (err) {
        onNotify(t('toast.security.trustFailed', { error: localizeError(String(err), t) }))
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta, t],
  )

  const removeWhitelist = useCallback(
    async (id: string) => {
      setBusyId(id)
      try {
        await invoke('remove_security_whitelist', { id })
        await refreshSecurityMeta()
        onNotify(t('toast.security.whitelistRemoved'))
      } catch (err) {
        onNotify(t('toast.security.whitelistRemoveFailed', { error: localizeError(String(err), t) }))
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta, t],
  )

  const verifyWithDefender = useCallback(
    async (finding: ThreatFinding) => {
      const path = finding.filePath
      setVerifyingPath(path)
      try {
        const res = await invoke<DefenderCheckResult>('verify_file_with_defender', { path })
        setDefenderResults((prev) => ({ ...prev, [path]: res }))
        setActiveReviewModal({ kind: 'defender', finding, result: res })
      } catch (err) {
        setActiveReviewModal({
          kind: 'defender',
          finding,
          error: localizeError(String(err), t),
        })
      } finally {
        setVerifyingPath((cur) => (cur === path ? null : cur))
      }
    },
    [t],
  )

  const updateCommunityRules = useCallback(async () => {
    setUpdatingRules(true)
    try {
      const rep = await invoke<RulesUpdateReport>('update_community_yara_rules')
      await refreshSecurityMeta()
      if (rep.failed > 0) {
        onNotify(
          t('toast.security.rulesUpdatedPartial', {
            succeeded: rep.succeeded,
            total: rep.totalCommunityRules,
            failed: rep.failed,
          }),
        )
      } else {
        onNotify(
          t('toast.security.rulesUpdated', {
            succeeded: rep.succeeded,
            total: rep.totalCommunityRules,
          }),
        )
      }
    } catch (err) {
      onNotify(t('toast.security.rulesUpdateFailed', { error: localizeError(String(err), t) }))
    } finally {
      setUpdatingRules(false)
    }
  }, [onNotify, refreshSecurityMeta, t])

  const importLocalYara = useCallback(
    async (path: string) => {
      try {
        const cnt = await invoke<number>('import_local_yara_rule', { path })
        await refreshSecurityMeta()
        onNotify(t('toast.security.yaraImported', { count: cnt }))
      } catch (err) {
        onNotify(t('toast.security.yaraImportFailed', { error: localizeError(String(err), t) }))
      }
    },
    [onNotify, refreshSecurityMeta, t],
  )

  const queryCloudIntel = useCallback(
    async (finding: ThreatFinding) => {
      setQueryingIntelId(finding.id)
      try {
        const res = await invoke<CloudIntelResult>('query_cloud_threat_intel', {
          sha256: finding.sha256,
          evidence: finding.evidence || null,
        })
        setIntelResults((prev) => ({ ...prev, [finding.id]: res }))
        setActiveReviewModal({ kind: 'intel', finding, result: res })
      } catch (err) {
        setActiveReviewModal({
          kind: 'intel',
          finding,
          error: localizeError(String(err), t),
        })
      } finally {
        setQueryingIntelId((cur) => (cur === finding.id ? null : cur))
      }
    },
    [t],
  )

  const restoreQuarantine = useCallback(
    async (id: string) => {
      setBusyId(id)
      try {
        const restoredPath = await invoke<string>('restore_quarantine_record', { id })
        await refreshSecurityMeta()
        onNotify(t('toast.security.quarantineRestored', { path: restoredPath }))
      } catch (err) {
        onNotify(t('toast.security.quarantineRestoreFailed', { error: localizeError(String(err), t) }))
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta, t],
  )

  const deleteQuarantine = useCallback(
    async (id: string) => {
      setBusyId(id)
      try {
        await invoke('delete_quarantine_record', { id })
        await refreshSecurityMeta()
        onNotify(t('toast.security.quarantineDeleted'))
      } catch (err) {
        onNotify(t('toast.security.quarantineDeleteFailed', { error: localizeError(String(err), t) }))
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta, t],
  )

  return {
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
    setActiveReviewModal,
    busyId,
    startScan,
    resumeScan,
    clearCheckpoint,
    saveIntelConfig,
    saveLlmConfig,
    reviewFindingWithLlm,
    cancelScan,
    reloadRules,
    openRulesDir,
    updateCommunityRules,
    importLocalYara,
    quarantineFinding,
    dismissFinding,
    trustFinding,
    removeWhitelist,
    verifyWithDefender,
    queryCloudIntel,
    restoreQuarantine,
    deleteQuarantine,
    refreshSecurityMeta,
  }
}
