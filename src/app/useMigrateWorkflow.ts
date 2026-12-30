import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type {
  ExternalLinkEntry,
  MigrationProgress,
  MigrationRecord,
  PrecheckReport,
} from '../types'
import type { MigrateSubview } from '../pages/MigrateHubPage'
import type { ActiveMigrationOp } from '../pages/MigrationsPage'
import type { TabKey } from '../types/navigation'
import { formatBytes } from '../utils/format'
import { localizeError } from '../i18n'
import type { TranslateFn } from '../i18n/localize'

interface UseMigrateWorkflowOptions {
  showToast: (msg: string) => void
  t: TranslateFn
  loadBaseData: () => Promise<void>
  setTab: (tab: TabKey) => void
}

export function useMigrateWorkflow({
  showToast,
  t,
  loadBaseData,
  setTab,
}: UseMigrateWorkflowOptions) {
  const [migrateSourceInit, setMigrateSourceInit] = useState('')
  const [migrateSubview, setMigrateSubview] = useState<MigrateSubview>('home')
  const [migrating, setMigrating] = useState(false)
  const [migrationProgress, setMigrationProgress] = useState<MigrationProgress | null>(null)
  const [externalLinks, setExternalLinks] = useState<ExternalLinkEntry[]>([])
  const [hasScannedExternal, setHasScannedExternal] = useState(false)
  const [scanningExternal, setScanningExternal] = useState(false)
  const [includeSameDriveLinks, setIncludeSameDriveLinks] = useState(false)
  const [adoptingPath, setAdoptingPath] = useState<string | null>(null)
  const [activeMigrationOp, setActiveMigrationOp] = useState<ActiveMigrationOp | null>(null)
  const [migrationOpProgress, setMigrationOpProgress] = useState<MigrationProgress | null>(null)

  useEffect(() => {
    const unlistenMigration = listen<MigrationProgress>('migration-progress', (event) => {
      setMigrationProgress(event.payload)
    })
    const unlistenMigrationOp = listen<MigrationProgress>('migration-op-progress', (event) => {
      setMigrationOpProgress(event.payload)
    })
    return () => {
      void unlistenMigration.then((fn) => fn())
      void unlistenMigrationOp.then((fn) => fn())
    }
  }, [])

  const handleRevealFile = async (path: string) => {
    try {
      await invoke('reveal_in_explorer', { path })
    } catch (err) {
      showToast(t('toast.revealFailed', { error: localizeError(String(err), t) }))
    }
  }

  const handleOpenDirectory = async (path: string) => {
    try {
      await invoke('open_directory', { path })
    } catch (err) {
      showToast(t('toast.openDirFailed', { error: localizeError(String(err), t) }))
    }
  }

  const handlePrecheck = (sourcePath: string, targetPath: string) =>
    invoke<PrecheckReport>('precheck_migration', { sourcePath, targetPath })

  const handleStartMigrate = async (params: {
    sourcePath: string
    targetPath: string
    label?: string
    keepBackup: boolean
  }) => {
    setMigrating(true)
    setMigrationProgress(null)
    try {
      await invoke<MigrationRecord>('start_migration', params)
      await loadBaseData()
      showToast(t('toast.migrateSuccess'))
      setMigrateSubview('manage')
      setTab('migrate')
    } finally {
      setMigrating(false)
      setMigrationProgress(null)
    }
  }

  const handleCancelMigrate = (sourcePath: string) => {
    void invoke('cancel_migration', { sourcePath })
  }

  const handleDeleteBackup = async (record: MigrationRecord) => {
    setMigrationOpProgress(null)
    setActiveMigrationOp({ id: record.id, action: 'free_space', label: record.label })
    try {
      const freed = await invoke<number>('delete_migration_backup', { id: record.id })
      await loadBaseData()
      showToast(
        freed > 0
          ? t('toast.freeSpaceSuccess', { size: formatBytes(freed) })
          : t('toast.freeSpaceCleaned'),
      )
    } catch (err) {
      showToast(t('toast.freeSpaceFailed', { error: localizeError(String(err), t) }))
    } finally {
      setActiveMigrationOp(null)
      setMigrationOpProgress(null)
    }
  }

  const handleRestore = async (record: MigrationRecord) => {
    setMigrationOpProgress(null)
    setActiveMigrationOp({ id: record.id, action: 'restore', label: record.label })
    try {
      await invoke('restore_migration', { id: record.id, deleteTarget: true })
      await loadBaseData()
      showToast(t('toast.restoreSuccess', { label: record.label }))
    } catch (err) {
      showToast(t('toast.restoreFailed', { error: localizeError(String(err), t) }))
    } finally {
      setActiveMigrationOp(null)
      setMigrationOpProgress(null)
    }
  }

  const handleScanExternalLinks = async (includeSameDrive: boolean) => {
    setIncludeSameDriveLinks(includeSameDrive)
    setScanningExternal(true)
    try {
      const list = await invoke<ExternalLinkEntry[]>('scan_external_links', {
        includeSameDrive,
      })
      setExternalLinks(list)
      setHasScannedExternal(true)
      showToast(
        list.length > 0
          ? t('toast.externalFound', { count: list.length })
          : t('toast.externalNone'),
      )
    } catch (err) {
      showToast(t('toast.externalScanFailed', { error: localizeError(String(err), t) }))
    } finally {
      setScanningExternal(false)
    }
  }

  const handleAdoptExternalLink = async (entry: ExternalLinkEntry) => {
    setAdoptingPath(entry.sourcePath)
    try {
      await invoke<MigrationRecord>('adopt_external_link', {
        sourcePath: entry.sourcePath,
        label: entry.label,
      })
      setExternalLinks((prev) =>
        prev.filter((item) => item.sourcePath.toLowerCase() !== entry.sourcePath.toLowerCase()),
      )
      await loadBaseData()
      showToast(t('toast.adoptSuccess', { label: entry.label }))
    } catch (err) {
      showToast(t('toast.adoptFailed', { error: localizeError(String(err), t) }))
    } finally {
      setAdoptingPath(null)
    }
  }

  const handleRecover = async (taskId: string, action: 'rollback' | 'finish') => {
    try {
      await invoke('recover_task', { taskId, action })
      await loadBaseData()
      showToast(action === 'rollback' ? t('toast.recoverRollback') : t('toast.recoverFinish'))
    } catch (err) {
      showToast(t('toast.recoverFailed', { error: localizeError(String(err), t) }))
    }
  }

  return {
    migrateSourceInit,
    setMigrateSourceInit,
    migrateSubview,
    setMigrateSubview,
    migrating,
    migrationProgress,
    externalLinks,
    hasScannedExternal,
    scanningExternal,
    includeSameDriveLinks,
    adoptingPath,
    activeMigrationOp,
    migrationOpProgress,
    handleRevealFile,
    handleOpenDirectory,
    handlePrecheck,
    handleStartMigrate,
    handleCancelMigrate,
    handleDeleteBackup,
    handleRestore,
    handleScanExternalLinks,
    handleAdoptExternalLink,
    handleRecover,
  }
}
