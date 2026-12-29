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

interface UseSecurityScanOptions {
  onNotify: (msg: string) => void
}

/**
 * 安全扫描、白名单、Defender 复核与隔离区管理 Hook
 */
export function useSecurityScan({ onNotify }: UseSecurityScanOptions) {
  const [engineInfo, setEngineInfo] = useState<SecurityEngineInfo | null>(null)
  const [quarantineRecords, setQuarantineRecords] = useState<QuarantineRecord[]>([])
  const [whitelistEntries, setWhitelistEntries] = useState<WhitelistEntry[]>([])
  const [defenderResults, setDefenderResults] = useState<Record<string, DefenderCheckResult>>({})
  const [verifyingPath, setVerifyingPath] = useState<string | null>(null)
  const [intelResults, setIntelResults] = useState<Record<string, CloudIntelResult>>({})
  const [queryingIntelId, setQueryingIntelId] = useState<string | null>(null)
  const [updatingRules, setUpdatingRules] = useState(false)
  const [scanning, setScanning] = useState(false)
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
      onNotify(`加载安全引擎信息失败：${String(err)}`)
    }
  }, [onNotify])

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
      setScanProgress(null)
      try {
        const res = await invoke<SecurityScanReport>('start_security_scan', {
          mode,
          customPath: customPath ?? null,
        })
        setReport(res)
        if (res.cancelled) {
          onNotify('安全扫描已取消')
        } else if (res.findings.length === 0) {
          const advNote =
            res.advisories.length > 0 ? `（另有 ${res.advisories.length} 条低风险审查提示）` : ''
          onNotify(`扫描完成，共检查 ${res.scannedFiles} 个文件，未发现高危威胁${advNote}`)
        } else {
          onNotify(`扫描完成，发现 ${res.findings.length} 处高置信度威胁，请及时核查`)
        }
      } catch (err) {
        onNotify(`安全扫描失败：${String(err)}`)
      } finally {
        setScanning(false)
        setScanProgress(null)
      }
    },
    [onNotify],
  )

  const cancelScan = useCallback(() => {
    void invoke('cancel_security_scan')
  }, [])

  const reloadRules = useCallback(async () => {
    try {
      const info = await invoke<SecurityEngineInfo>('reload_yara_rules')
      setEngineInfo(info)
      onNotify(
        `规则库已重载：内置 ${info.yaraBuiltinRules} 条 + 自定义 ${info.yaraCustomRules} 条 YARA 规则`,
      )
    } catch (err) {
      onNotify(`重载规则库失败：${String(err)}`)
    }
  }, [onNotify])

  const openRulesDir = useCallback(async () => {
    try {
      await invoke<string>('open_custom_rules_dir')
    } catch (err) {
      onNotify(`打开规则目录失败：${String(err)}`)
    }
  }, [onNotify])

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
        onNotify(`已安全移入隔离区：${finding.fileName}`)
      } catch (err) {
        onNotify(`移入隔离区失败：${String(err)}`)
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta],
  )

  const trustFinding = useCallback(
    async (finding: ThreatFinding) => {
      setBusyId(finding.id)
      try {
        await invoke<WhitelistEntry>('trust_security_file', {
          filePath: finding.filePath,
          sha256: finding.sha256,
          note: `忽略 ${finding.ruleId}（${finding.ruleName}）`,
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
        onNotify(`已加入 SHA-256 信任白名单：${finding.fileName}（若文件被篡改将自动重新告警）`)
      } catch (err) {
        onNotify(`加入白名单失败：${String(err)}`)
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta],
  )

  const removeWhitelist = useCallback(
    async (id: string) => {
      setBusyId(id)
      try {
        await invoke('remove_security_whitelist', { id })
        await refreshSecurityMeta()
        onNotify('已从信任白名单移除，下次扫描将重新检测')
      } catch (err) {
        onNotify(`移除白名单失败：${String(err)}`)
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta],
  )

  const verifyWithDefender = useCallback(
    async (path: string) => {
      setVerifyingPath(path)
      try {
        const res = await invoke<DefenderCheckResult>('verify_file_with_defender', { path })
        setDefenderResults((prev) => ({ ...prev, [path]: res }))
        onNotify(`Defender / AMSI 复核：${res.verdict}`)
      } catch (err) {
        onNotify(`Defender 复核失败：${String(err)}`)
      } finally {
        setVerifyingPath((cur) => (cur === path ? null : cur))
      }
    },
    [onNotify],
  )

  const updateCommunityRules = useCallback(async () => {
    setUpdatingRules(true)
    try {
      const rep = await invoke<RulesUpdateReport>('update_community_yara_rules')
      await refreshSecurityMeta()
      onNotify(
        `开源规则更新完成：成功 ${rep.succeeded} 个源（共 ${rep.totalCommunityRules} 条规则）${
          rep.failed > 0 ? `，失败 ${rep.failed} 个源` : ''
        }`,
      )
    } catch (err) {
      onNotify(`更新开源规则库失败：${String(err)}`)
    } finally {
      setUpdatingRules(false)
    }
  }, [onNotify, refreshSecurityMeta])

  const importLocalYara = useCallback(
    async (path: string) => {
      try {
        const cnt = await invoke<number>('import_local_yara_rule', { path })
        await refreshSecurityMeta()
        onNotify(`导入成功：已校验并加载 ${cnt} 条自定义 YARA 规则`)
      } catch (err) {
        onNotify(`导入 YARA 规则失败：${String(err)}`)
      }
    },
    [onNotify, refreshSecurityMeta],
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
        onNotify(`云端情报复核：${res.verdict}`)
      } catch (err) {
        onNotify(`云端情报查询失败：${String(err)}`)
      } finally {
        setQueryingIntelId((cur) => (cur === finding.id ? null : cur))
      }
    },
    [onNotify],
  )

  const restoreQuarantine = useCallback(
    async (id: string) => {
      setBusyId(id)
      try {
        const restoredPath = await invoke<string>('restore_quarantine_record', { id })
        await refreshSecurityMeta()
        onNotify(`已通过 SHA-256 校验并还原至：${restoredPath}`)
      } catch (err) {
        onNotify(`还原失败：${String(err)}`)
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta],
  )

  const deleteQuarantine = useCallback(
    async (id: string) => {
      setBusyId(id)
      try {
        await invoke('delete_quarantine_record', { id })
        await refreshSecurityMeta()
        onNotify('已从隔离区彻底销毁该文件')
      } catch (err) {
        onNotify(`彻底销毁失败：${String(err)}`)
      } finally {
        setBusyId(null)
      }
    },
    [onNotify, refreshSecurityMeta],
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
