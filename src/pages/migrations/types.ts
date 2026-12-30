import type {
  ExternalLinkEntry,
  MigrationProgress,
  MigrationRecord,
} from '../../types'

export interface ActiveMigrationOp {
  id: string
  action: 'free_space' | 'restore'
  label: string
}

export interface MigrationsPageProps {
  records: MigrationRecord[]
  externalLinks: ExternalLinkEntry[]
  hasScannedExternal: boolean
  scanningExternal: boolean
  includeSameDriveLinks: boolean
  adoptingPath: string | null
  activeOp: ActiveMigrationOp | null
  opProgress: MigrationProgress | null
  onRefresh: () => void
  onScanExternalLinks: (includeSameDrive: boolean) => void
  onAdoptExternalLink: (entry: ExternalLinkEntry) => void
  onRevealPath: (path: string) => void
  onOpenDirectory: (path: string) => void
  onFreeSpace: (record: MigrationRecord) => void
  onRestore: (record: MigrationRecord) => void
}
