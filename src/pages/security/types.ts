import type {
  CloudIntelResult,
  DefenderCheckResult,
  IntelConfigStatus,
  LlmConfigStatus,
  LlmReviewResult,
  QuarantineRecord,
  ScanMode,
  SecurityCheckpointSummary,
  SecurityEngineInfo,
  SecurityScanProgress,
  SecurityScanReport,
  ThreatFinding,
  ThreatSeverity,
  WhitelistEntry,
} from '../../types'

import type { ReviewModalPayload } from './ReviewDetailModal'

export type SecurityView = 'home' | 'result' | 'quarantine' | 'whitelist'
export type ResultTab = 'findings' | 'suspicious' | 'advisories' | 'assets'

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
  checkpoint: SecurityCheckpointSummary | null
  intelConfig: IntelConfigStatus | null
  savingIntelConfig: boolean
  llmConfig: LlmConfigStatus | null
  savingLlmConfig: boolean
  llmResults: Record<string, LlmReviewResult>
  reviewingLlmId: string | null
  activeReviewModal: ReviewModalPayload | null
  busyId: string | null
  onStartScan: (mode: ScanMode, customPath?: string) => void
  onResumeScan: () => void
  onClearCheckpoint: () => void
  onSaveIntelConfig: (vtKey?: string, haKey?: string) => Promise<void>
  onSaveLlmConfig: (endpoint: string, model: string, apiKey?: string) => Promise<void>
  onReviewFindingWithLlm: (finding: ThreatFinding) => void
  onOpenReviewModal: (payload: ReviewModalPayload | null) => void
  onCancelScan: () => void
  onReloadRules: () => void
  onOpenRulesDir: () => void
  onUpdateCommunityRules: () => void
  onImportLocalYara: (path: string) => void
  onQuarantineFinding: (finding: ThreatFinding) => void
  onDismissFinding: (findingId: string) => void
  onTrustFinding: (finding: ThreatFinding) => void
  onRemoveWhitelist: (id: string) => void
  onVerifyWithDefender: (finding: ThreatFinding) => void
  onQueryCloudIntel: (finding: ThreatFinding) => void
  onRestoreQuarantine: (id: string) => void
  onDeleteQuarantine: (id: string) => void
  onRevealFile: (path: string) => void
}
