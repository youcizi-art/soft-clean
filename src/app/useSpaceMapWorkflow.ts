import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { SpaceScanResult } from '../types'
import type { CachedSpaceScan } from '../pages/SpaceMapPage'
import { localizeError } from '../i18n'
import type { TranslateFn } from '../i18n/localize'

interface UseSpaceMapWorkflowOptions {
  showToast: (msg: string) => void
  t: TranslateFn
  localeTag: string
}

export function useSpaceMapWorkflow({ showToast, t, localeTag }: UseSpaceMapWorkflowOptions) {
  const [scanningSpaceDrive, setScanningSpaceDrive] = useState<string | null>(null)
  const [spaceResultsByDrive, setSpaceResultsByDrive] = useState<Record<string, CachedSpaceScan>>(
    {},
  )
  const [spaceMapDriveInit, setSpaceMapDriveInit] = useState<string | null>(null)

  const handleScanSpace = async (root: string) => {
    setScanningSpaceDrive(root)
    try {
      const res = await invoke<SpaceScanResult>('scan_space_map', { root })
      const scannedAt = new Date().toLocaleTimeString(localeTag, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
      setSpaceResultsByDrive((prev) => ({
        ...prev,
        [root]: { result: res, scannedAt },
      }))
    } catch (err) {
      showToast(t('toast.spaceScanFailed', { error: localizeError(String(err), t) }))
    } finally {
      setScanningSpaceDrive((cur) => (cur === root ? null : cur))
    }
  }

  return {
    scanningSpaceDrive,
    spaceResultsByDrive,
    spaceMapDriveInit,
    setSpaceMapDriveInit,
    handleScanSpace,
  }
}
