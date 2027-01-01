export type SafetyTier = 'safe' | 'review'
export type CleanAction = 'delete' | 'empty_recycle_bin' | 'external_only'
export type LinkType = 'junction' | 'symlink_dir' | 'symlink_file'
export type MigrationRiskLevel = 'recommended' | 'caution' | 'forbidden'
export type MigrationStatus =
  | 'healthy'
  | 'target_missing'
  | 'volume_offline'
  | 'link_missing'
  | 'target_mismatch'
  | 'has_backup'

export interface DriveSummary {
  root: string
  label: string
  fileSystem: string
  totalBytes: number
  freeBytes: number
  usedBytes: number
}

export interface PathClassification {
  path: string
  level: MigrationRiskLevel
  badge: string
  reason: string
}

export interface CleanupScanProgress {
  stepIndex: number
  totalSteps: number
  stepTitle: string
  foundBytes: number
}

export interface CleanupItem {
  id: string
  name: string
  paths: string[]
  sizeBytes: number
  fileCount: number
  detail: string
  minAgeHours?: number | null
  wholeFolder: boolean
  defaultChecked: boolean
  appId?: string
}

export interface CleanupCategory {
  id: string
  title: string
  description: string
  safety: SafetyTier
  action: CleanAction
  defaultChecked: boolean
  requiresAdmin: boolean
  blocked: boolean
  note?: string
  totalBytes: number
  items: CleanupItem[]
}

export interface CleanJob {
  categoryId: string
  action: CleanAction
  items: CleanupItem[]
}

export interface CleanResult {
  freedBytes: number
  recycledBytes: number
  skippedBytes: number
  deletedFiles: number
}

export interface MigratedBadge {
  targetPath: string
  savedBytes: number
  status: MigrationStatus
}

export interface SpaceNode {
  name: string
  fullPath: string
  sizeBytes: number
  fileCount: number
  isReparsePoint: boolean
  riskLevel: MigrationRiskLevel
  riskBadge: string
  riskReason: string
  migrated?: MigratedBadge
  children: SpaceNode[]
}

export interface BigFile {
  fullPath: string
  sizeBytes: number
}

export interface SpaceScanResult {
  root: SpaceNode
  totalFiles: number
  totalBytes: u64
  bigFiles: BigFile[]
}

type u64 = number

export interface MigrationPreset {
  id: string
  category: string
  label: string
  description: string
  path: string
  exists: boolean
  isAlreadyMigrated: boolean
  riskLevel: MigrationRiskLevel
  tip?: string
  sizeBytes: number
  fileCount: number
}

export interface ProcessLockInfo {
  pid: number
  name: string
}

export interface PrecheckReport {
  sourcePath: string
  targetPath: string
  canProceed: boolean
  blockingReasons: string[]
  warnings: string[]
  sizeBytes: number
  fileCount: number
  neededSpaceBytes: number
  targetFreeBytes: number
  childReparsePoints: string[]
  lockedBy: ProcessLockInfo[]
}

export interface MigrationProgress {
  taskId: string
  stage: string
  copiedBytes: number
  totalBytes: number
  copiedFiles: number
  totalFiles: number
  currentFile: string
}

export interface MigrationRecord {
  id: string
  label: string
  sourcePath: string
  targetPath: string
  backupPath?: string
  linkType: LinkType
  sizeBytes: number
  fileCount: number
  createdAt: string
  status: MigrationStatus
}

export interface ExternalLinkEntry {
  label: string
  sourcePath: string
  targetPath: string
  linkType: LinkType
  isCrossDrive: boolean
  isRelative: boolean
  sizeBytes: number
  fileCount: number
  status: MigrationStatus
  canAdopt: boolean
}

export interface JournalEntry {
  taskId: string
  label: string
  sourcePath: string
  targetPath: string
  tempTargetPath: string
  backupPath: string
  state: string
  sizeBytes: number
  fileCount: number
  keepBackup: boolean
  updatedAt: string
}

export type ThreatSeverity = 'critical' | 'high' | 'medium' | 'low'
export type FindingDisposition = 'threat' | 'suspicious' | 'advisory'
export type TrustTier = 'official_builtin' | 'standard'
export type ThreatCategory =
  | 'prompt_injection'
  | 'unicode_steganography'
  | 'mcp_supply_chain'
  | 'credential_exfiltration'
  | 'ai_worm_persistence'
  | 'malware_signature'

export type ScanMode = 'ai_audit' | 'quick_malware' | 'custom_path'
export type AiAssetKind =
  | 'agent_config'
  | 'mcp_config'
  | 'skill_file'
  | 'rule_file'
  | 'hook_or_script'

export interface AiAssetItem {
  toolName: string
  kind: AiAssetKind
  trustTier: TrustTier
  path: string
  sizeBytes: number
}

export interface ThreatFinding {
  id: string
  filePath: string
  fileName: string
  fileSize: number
  sha256: string
  severity: ThreatSeverity
  disposition: FindingDisposition
  confidence: number
  trustTier: TrustTier
  category: ThreatCategory
  ruleId: string
  ruleName: string
  engine: string
  summary: string
  evidence: string
  lineNumber?: number
  recommendation: string
}

export interface SecurityScanProgress {
  scannedFiles: number
  totalCandidates: number
  threatsFound: number
  advisoriesFound: number
  currentPath: string
  stage: string
}

export interface SecurityScanReport {
  mode: ScanMode
  targetLabel: string
  scannedFiles: number
  skippedFiles: number
  whitelistedSkipped: number
  durationMs: number
  yaraRuleCount: number
  discoveredAiAssets: AiAssetItem[]
  findings: ThreatFinding[]
  suspicious?: ThreatFinding[]
  advisories: ThreatFinding[]
  cancelled: boolean
  resumable?: boolean
}

export interface SecurityCheckpointSummary {
  mode: ScanMode
  customPath?: string | null
  targetLabel: string
  scannedFiles: number
  threatsFound: number
  suspiciousFound?: number
  advisoriesFound: number
  savedAt: string
}

export interface IntelConfigStatus {
  hasVirustotalKey: boolean
  virustotalKeyMasked?: string | null
  hasHybridAnalysisKey: boolean
  hybridAnalysisKeyMasked?: string | null
}

export interface LlmConfigStatus {
  configured: boolean
  endpoint: string
  model: string
  hasApiKey: boolean
  apiKeyMasked?: string | null
}

export interface LlmReviewResult {
  verdict: 'malicious' | 'suspicious' | 'benign'
  confidence: number
  summary: string
  reason: string
  modelUsed: string
}

export interface QuarantineRecord {
  id: string
  originalPath: string
  fileName: string
  quarantinePath: string
  sha256: string
  sizeBytes: number
  reason: string
  severity: ThreatSeverity
  quarantinedAt: string
}

export interface WhitelistEntry {
  id: string
  filePath: string
  fileName: string
  sha256: string
  note: string
  addedAt: string
}

export interface DefenderCheckResult {
  available: boolean
  clean: boolean
  verdict: string
  detail: string
}

export interface AgentBaselineSummary {
  id: string
  name: string
  vendor: string
  allowedDomains: string[]
  coreMarkers: string[]
  builtinSkillMarkers: string[]
}

export interface RuleSourceStatus {
  id: string
  name: string
  url: string
  ok: boolean
  ruleCount: number
  message: string
}

export interface RulesUpdateReport {
  updatedAt: string
  succeeded: number
  failed: number
  totalCommunityRules: number
  sources: RuleSourceStatus[]
}

export interface IntelSourceCheck {
  provider: 'malwarebazaar' | 'threatfox' | 'virustotal' | 'hybrid_analysis' | string
  status:
    | 'malicious'
    | 'benign'
    | 'low_consensus'
    | 'not_found'
    | 'not_configured'
    | 'skipped'
    | 'auth_error'
    | 'rate_limited'
    | 'error'
    | string
  maliciousCount?: number | null
  totalCount?: number | null
  threatScore?: number | null
  verdictRaw?: string | null
  detailRaw?: string | null
}

export interface CloudIntelResult {
  queriedHash: string
  hashMatched: boolean
  consensusBenign?: boolean
  verdictCode?: 'malicious' | 'benign' | 'unknown' | string
  malwareFamily?: string | null
  malwareTags: string[]
  firstSeen?: string | null
  iocQueried?: string | null
  iocMatched: boolean
  iocMalware?: string | null
  vtMalicious?: number | null
  vtTotal?: number | null
  vtSummary?: string | null
  haVerdict?: string | null
  haThreatScore?: number | null
  haSummary?: string | null
  sources?: IntelSourceCheck[]
  verdict: string
  detail: string
}

export interface SecurityEngineInfo {
  yaraBuiltinRules: number
  yaraCustomRules: number
  aiRuleCount: number
  customRulesDir: string
  quarantineCount: number
  whitelistCount: number
  defenderAvailable: boolean
  builtinAgentProfiles: AgentBaselineSummary[]
  lastRulesUpdate?: RulesUpdateReport | null
}
