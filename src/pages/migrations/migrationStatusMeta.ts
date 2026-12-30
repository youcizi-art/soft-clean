import { useMemo } from 'react'
import type { MigrationStatus } from '../../types'
import { useI18n } from '../../i18n'

export function useMigrationStatusMeta() {
  const { t } = useI18n()

  return useMemo(
    (): Record<MigrationStatus, { label: string; className: string }> => ({
      healthy: {
        label: t('migrations.statusHealthy'),
        className: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
      },
      has_backup: {
        label: t('migrations.statusHasBackup'),
        className: 'bg-blue-500/15 text-blue-700 border-blue-500/30',
      },
      target_missing: {
        label: t('migrations.statusTargetMissing'),
        className: 'bg-rose-500/15 text-rose-700 border-rose-500/30',
      },
      volume_offline: {
        label: t('migrations.statusVolumeOffline'),
        className: 'bg-amber-500/15 text-amber-700 border-amber-500/30',
      },
      link_missing: {
        label: t('migrations.statusLinkMissing'),
        className: 'bg-amber-500/15 text-amber-700 border-amber-500/30',
      },
      target_mismatch: {
        label: t('migrations.statusTargetMismatch'),
        className: 'bg-rose-500/15 text-rose-700 border-rose-500/30',
      },
    }),
    [t],
  )
}
