import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type {
  CleanJob,
  CleanResult,
  CleanupCategory,
  CleanupScanProgress,
  DriveSummary,
} from '../types'
import type { ScopedCleanupScan } from '../pages/CleanupPage'
import { localizeError } from '../i18n'
import type { TranslateFn } from '../i18n/localize'

interface UseCleanupWorkflowOptions {
  showToast: (msg: string) => void
  t: TranslateFn
  localeTag: string
  setDrives: (drives: DriveSummary[]) => void
}

export function useCleanupWorkflow({
  showToast,
  t,
  localeTag,
  setDrives,
}: UseCleanupWorkflowOptions) {
  const [cleanupScansByScope, setCleanupScansByScope] = useState<Record<string, ScopedCleanupScan>>(
    {},
  )
  const [scanningCleanup, setScanningCleanup] = useState(false)
  const [cleanupProgress, setCleanupProgress] = useState<CleanupScanProgress | null>(null)
  const [cleaning, setCleaning] = useState(false)
  const [lastScanAt, setLastScanAt] = useState<Date | null>(null)
  const activeCleanupDriveRef = useRef<string | null>(null)

  useEffect(() => {
    const unlistenCleanup = listen<CleanupScanProgress>('cleanup-scan-progress', (event) => {
      setCleanupProgress(event.payload)
    })
    return () => {
      void unlistenCleanup.then((fn) => fn())
    }
  }, [])

  const handleScanCleanup = async (driveRoot?: string | null) => {
    const targetDrive = driveRoot ?? null
    const scopeKey = targetDrive ?? '__all__'
    activeCleanupDriveRef.current = targetDrive
    setCleanupProgress(null)
    setScanningCleanup(true)
    try {
      const res = await invoke<CleanupCategory[]>('scan_cleanup', { driveRoot: targetDrive })
      const scannedAtDate = new Date()
      const nowStr = scannedAtDate.toLocaleTimeString(localeTag, {
        hour: '2-digit',
        minute: '2-digit',
      })
      setCleanupScansByScope((prev) => ({
        ...prev,
        [scopeKey]: {
          categories: res,
          scannedAt: t('common.todayAt', { time: nowStr }),
          cleanResult: null,
        },
      }))
      setLastScanAt(scannedAtDate)
    } catch (err) {
      showToast(t('toast.scanFailed', { error: localizeError(String(err), t) }))
    } finally {
      setScanningCleanup(false)
      setCleanupProgress(null)
    }
  }

  const handleClean = async (
    jobs: CleanJob[],
    recycleReview: boolean,
    driveRoot?: string | null,
  ) => {
    const targetDrive = driveRoot ?? null
    const scopeKey = targetDrive ?? '__all__'
    setCleaning(true)
    try {
      const res = await invoke<CleanResult>('run_cleanup', {
        jobs,
        recycleReview,
        driveRoot: targetDrive,
      })
      const [driveList, newCats] = await Promise.all([
        invoke<DriveSummary[]>('list_drives'),
        invoke<CleanupCategory[]>('scan_cleanup', { driveRoot: targetDrive }),
      ])
      const nowStr = new Date().toLocaleTimeString(localeTag, {
        hour: '2-digit',
        minute: '2-digit',
      })
      setDrives(driveList)
      setCleanupScansByScope((prev) => ({
        ...prev,
        [scopeKey]: {
          categories: newCats,
          scannedAt: t('common.todayAt', { time: nowStr }),
          cleanResult: res,
        },
      }))
    } catch (err) {
      showToast(t('toast.cleanFailed', { error: localizeError(String(err), t) }))
    } finally {
      setCleaning(false)
    }
  }

  const handleRestartAdmin = async () => {
    try {
      await invoke('restart_as_admin')
    } catch (err) {
      showToast(t('toast.restartAdminFailed', { error: localizeError(String(err), t) }))
    }
  }

  const handleDisableHibernation = async () => {
    try {
      const ok = await invoke<boolean>('set_hibernation', { enable: false })
      if (ok) {
        showToast(t('toast.hibernationDisabled'))
        window.setTimeout(() => void handleScanCleanup(), 1500)
      } else {
        showToast(t('toast.adminCancelled'))
      }
    } catch (err) {
      showToast(t('toast.hibernationFailed', { error: localizeError(String(err), t) }))
    }
  }

  const handleOpenDiskCleanup = async () => {
    try {
      await invoke('open_windows_disk_cleanup')
    } catch (err) {
      showToast(t('toast.diskCleanupFailed', { error: localizeError(String(err), t) }))
    }
  }

  const handleOpenSteamUninstall = async (appId: string) => {
    try {
      await invoke('open_steam_uninstall', { appId })
    } catch (err) {
      showToast(t('toast.steamUninstallFailed', { error: localizeError(String(err), t) }))
    }
  }

  return {
    cleanupScansByScope,
    scanningCleanup,
    cleanupProgress,
    cleaning,
    lastScanAt,
    handleScanCleanup,
    handleClean,
    handleRestartAdmin,
    handleDisableHibernation,
    handleOpenDiskCleanup,
    handleOpenSteamUninstall,
  }
}
