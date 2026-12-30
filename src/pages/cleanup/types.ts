import type {
  CleanJob,
  CleanResult,
  CleanupCategory,
  CleanupScanProgress,
  DriveSummary,
} from '../../types'
import type { TabKey } from '../../types/navigation'

export interface ScopedCleanupScan {
  categories: CleanupCategory[]
  scannedAt: string
  cleanResult: CleanResult | null
}

export interface CleanupPageProps {
  drives: DriveSummary[]
  scansByScope: Record<string, ScopedCleanupScan>
  scanning: boolean
  scanProgress: CleanupScanProgress | null
  cleaning: boolean
  isAdmin: boolean
  onScan: (driveRoot?: string | null) => void
  onClean: (jobs: CleanJob[], recycleReview: boolean, driveRoot?: string | null) => void
  onRestartAdmin: () => void
  onDisableHibernation: () => void
  onOpenDiskCleanup: () => void
  onOpenSteamUninstall: (appId: string) => void
  onNavigate: (tab: TabKey, options?: { drive?: string }) => void
}
