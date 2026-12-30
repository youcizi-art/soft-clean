import { useCallback, useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type {
  CloudIntelResult,
  DefenderCheckResult,
  QuarantineRecord,
  RulesUpdateReport,
  ScanMode,
  SecurityEngineInfo,
  SecurityScanProgress,
  SecurityScanReport,
  ThreatFinding,
  WhitelistEntry,
} from '../types'
import { localizeError, localizeSecurityText, useI18n } from '../i18n'

interface UseSecurityScanOptions {
  onNotify: (msg: string) => void
}

/**
 * 安全扫描、白名单、Defender 复核与隔离区管理 Hook
 */
export function useSecurityScan({ onNotify }: UseSecurityScanOptions) {
  const { t } = useI18n()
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
  const [busyId, setBusyId] = useState<string | null>(null)

  const refreshSecurityMeta = useCallback(async () => {
    try {
      const [info, records, whitelist] = await Promise.all([
        invoke<SecurityEngineInfo>('get_security_engine_info'),
        invoke<QuarantineRecord[]>('list_quarantine_records'),
        invoke<WhitelistEntry[]>('list_security_whitelist'),
      ])
      setEngineInfo(info)
      setQuarantineRecords(records)
      setWhitelistEntries(whitelist)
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
      }
    },
    [onNotify, t],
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
    async (path: string) => {
      setVerifyingPath(path)
      try {
        const res = await invoke<DefenderCheckResult>('verify_file_with_defender', { path })
        setDefenderResults((prev) => ({ ...prev, [path]: res }))
        onNotify(t('toast.security.defenderResult', { verdict: localizeSecurityText(res.verdict, t) }))
      } catch (err) {
        onNotify(t('toast.security.defenderFailed', { error: localizeError(String(err), t) }))
      } finally {
        setVerifyingPath((cur) => (cur === path ? null : cur))
      }
    },
    [onNotify, t],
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
        onNotify(t('toast.security.intelResult', { verdict: localizeSecurityText(res.verdict, t) }))
      } catch (err) {
        onNotify(t('toast.security.intelFailed', { error: localizeError(String(err), t) }))
      } finally {
        setQueryingIntelId((cur) => (cur === finding.id ? null : cur))
      }
    },
    [onNotify, t],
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
    busyId,
    startScan,
    cancelScan,
    reloadRules,
    openRulesDir,
    updateCommunityRules,
    importLocalYara,
    quarantineFinding,
    trustFinding,
    removeWhitelist,
    verifyWithDefender,
    queryCloudIntel,
    restoreQuarantine,
    deleteQuarantine,
    refreshSecurityMeta,
  }
}
