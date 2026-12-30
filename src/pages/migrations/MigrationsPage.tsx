import { useState } from 'react'
import type { MigrationRecord } from '../../types'
import { useMigrationStatusMeta } from './migrationStatusMeta'
import type { MigrationsPageProps } from './types'
import { MigrationsSummaryHeader } from './MigrationsSummaryHeader'
import { ManagedMigrationList } from './ManagedMigrationList'
import { ExternalLinksPanel } from './ExternalLinksPanel'
import { ConfirmFreeSpaceModal } from './ConfirmFreeSpaceModal'
import { ConfirmRestoreModal } from './ConfirmRestoreModal'
import { MigrationOpProgressModal } from './MigrationOpProgressModal'

/**
 * 已迁移连接台账与外部连接发现管理页面
 */
export function MigrationsPage({
  records,
  externalLinks,
  hasScannedExternal,
  scanningExternal,
  includeSameDriveLinks,
  adoptingPath,
  activeOp,
  opProgress,
  onRefresh,
  onScanExternalLinks,
  onAdoptExternalLink,
  onRevealPath,
  onOpenDirectory,
  onFreeSpace,
  onRestore,
}: MigrationsPageProps) {
  const [activeTab, setActiveTab] = useState<'managed' | 'external'>('managed')
  const [confirmFreeRecord, setConfirmFreeRecord] = useState<MigrationRecord | null>(null)
  const [confirmRestoreRecord, setConfirmRestoreRecord] = useState<MigrationRecord | null>(null)

  const statusMeta = useMigrationStatusMeta()

  const totalSaved = records.reduce((acc, r) => acc + r.sizeBytes, 0)
  const pendingFreeBytes = records
    .filter((r) => Boolean(r.backupPath))
    .reduce((acc, r) => acc + r.sizeBytes, 0)

  const opPct =
    opProgress && opProgress.totalBytes > 0
      ? Math.min(100, (opProgress.copiedBytes / opProgress.totalBytes) * 100)
      : opProgress && opProgress.totalFiles > 0
        ? Math.min(100, (opProgress.copiedFiles / opProgress.totalFiles) * 100)
        : 0

  const triggerExternalScan = (includeSame: boolean) => {
    setActiveTab('external')
    onScanExternalLinks(includeSame)
  }

  return (
    <div className="space-y-5">
      <MigrationsSummaryHeader
        totalSaved={totalSaved}
        recordsCount={records.length}
        pendingFreeBytes={pendingFreeBytes}
        externalLinksCount={externalLinks.length}
        scanningExternal={scanningExternal}
        activeOp={activeOp}
        includeSameDriveLinks={includeSameDriveLinks}
        activeTab={activeTab}
        onActiveTabChange={setActiveTab}
        onRefresh={onRefresh}
        triggerExternalScan={triggerExternalScan}
      />

      {/* Tab 1: CizhenyuClean 托管列表 */}
      {activeTab === 'managed' && (
        <ManagedMigrationList
          records={records}
          statusMeta={statusMeta}
          activeOp={activeOp}
          onOpenDirectory={onOpenDirectory}
          onConfirmFree={setConfirmFreeRecord}
          onConfirmRestore={setConfirmRestoreRecord}
        />
      )}

      {/* Tab 2: 外部发现的连接列表 */}
      {activeTab === 'external' && (
        <ExternalLinksPanel
          statusMeta={statusMeta}
          externalLinks={externalLinks}
          hasScannedExternal={hasScannedExternal}
          scanningExternal={scanningExternal}
          includeSameDriveLinks={includeSameDriveLinks}
          adoptingPath={adoptingPath}
          activeOp={activeOp}
          onAdoptExternalLink={onAdoptExternalLink}
          onRevealPath={onRevealPath}
          onOpenDirectory={onOpenDirectory}
          triggerExternalScan={triggerExternalScan}
        />
      )}

      <ConfirmFreeSpaceModal
        record={confirmFreeRecord}
        onClose={() => setConfirmFreeRecord(null)}
        onConfirm={onFreeSpace}
      />

      <ConfirmRestoreModal
        record={confirmRestoreRecord}
        onClose={() => setConfirmRestoreRecord(null)}
        onConfirm={onRestore}
      />

      <MigrationOpProgressModal
        activeOp={activeOp}
        opProgress={opProgress}
        opPct={opPct}
      />
    </div>
  )
}
