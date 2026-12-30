import { useCallback, useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { DriveSummary, JournalEntry, MigrationPreset, MigrationRecord } from '../types'
import { localizeError } from '../i18n'
import type { TranslateFn } from '../i18n/localize'

interface UseAppBootstrapOptions {
  showToast: (msg: string) => void
  t: TranslateFn
}

export function useAppBootstrap({ showToast, t }: UseAppBootstrapOptions) {
  const [drives, setDrives] = useState<DriveSummary[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [presets, setPresets] = useState<MigrationPreset[]>([])
  const [measuringPresets, setMeasuringPresets] = useState(false)
  const [records, setRecords] = useState<MigrationRecord[]>([])
  const [recoveryTasks, setRecoveryTasks] = useState<JournalEntry[]>([])

  const refreshPresetSizes = useCallback(async () => {
    setMeasuringPresets(true)
    try {
      const measured = await invoke<MigrationPreset[]>('get_migration_presets', { withSizes: true })
      setPresets(measured)
    } catch {
      // 测算失败时保留基础列表
    } finally {
      setMeasuringPresets(false)
    }
  }, [])

  const loadBaseData = useCallback(async () => {
    try {
      const [adminFlag, driveList, presetList, migrationList, recoveries] = await Promise.all([
        invoke<boolean>('is_admin'),
        invoke<DriveSummary[]>('list_drives'),
        invoke<MigrationPreset[]>('get_migration_presets', { withSizes: false }),
        invoke<MigrationRecord[]>('list_migrations'),
        invoke<JournalEntry[]>('list_recovery_tasks'),
      ])
      setIsAdmin(adminFlag)
      setDrives(driveList)
      setPresets(presetList)
      setRecords(migrationList)
      setRecoveryTasks(recoveries)
      void refreshPresetSizes()
    } catch (err) {
      showToast(t('toast.initFailed', { error: localizeError(String(err), t) }))
    }
  }, [refreshPresetSizes, showToast, t])

  useEffect(() => {
    void loadBaseData()
  }, [loadBaseData])

  return {
    drives,
    setDrives,
    isAdmin,
    presets,
    measuringPresets,
    records,
    recoveryTasks,
    refreshPresetSizes,
    loadBaseData,
  }
}
