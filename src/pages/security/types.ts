import type {
  CloudIntelResult,
  DefenderCheckResult,
  QuarantineRecord,
  ScanMode,
  SecurityEngineInfo,
  SecurityScanProgress,
  SecurityScanReport,
  ThreatFinding,
  ThreatSeverity,
  WhitelistEntry,
} from '../../types'

export type SecurityView = 'home' | 'result' | 'quarantine' | 'whitelist'
export type ResultTab = 'findings' | 'advisories' | 'assets'

export type SeverityMeta = Record<ThreatSeverity, { label: string; cls: string }>

export interface SecurityPageProps {
  engineInfo: SecurityEngineInfo | null
  quarantineRecords: QuarantineRecord[]
  whitelistEntries: WhitelistEntry[]
  defenderResults: Record<string, DefenderCheckResult>
  verifyingPath: string | null
  intelResults: Record<string, CloudIntelResult>
  queryingIntelId: string | null
  updatingRules: boolean
  scanning: boolean
  cancelling: boolean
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
