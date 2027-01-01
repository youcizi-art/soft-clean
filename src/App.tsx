import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CleanupPage } from './pages/CleanupPage'
import { SpaceMapPage } from './pages/SpaceMapPage'
import { MigrateHubPage } from './pages/MigrateHubPage'
import { SecurityPage } from './pages/SecurityPage'
import { useSecurityScan } from './hooks/useSecurityScan'
import { FloatingTitleBar } from './components/FloatingTitleBar'
import { useI18n } from './i18n'
import type { TabKey } from './types/navigation'
import { useToast } from './app/useToast'
import { useAppBootstrap } from './app/useAppBootstrap'
import { useCleanupWorkflow } from './app/useCleanupWorkflow'
import { useSpaceMapWorkflow } from './app/useSpaceMapWorkflow'
import { useMigrateWorkflow } from './app/useMigrateWorkflow'
import { AppSidebar } from './app/AppSidebar'
import { RecoveryBanner } from './app/RecoveryBanner'
import { AppStatusBar } from './app/AppStatusBar'
import { AppToast } from './app/AppToast'

export type { TabKey } from './types/navigation'

export default function App() {
  const { t, locale, localeTag } = useI18n()
  const showBrandProduct = locale === 'zh' || locale === 'ja'
  const [tab, setTab] = useState<TabKey>('cleanup')

  const { toast, showToast } = useToast()
  const security = useSecurityScan({ onNotify: showToast })

  const {
    drives,
    setDrives,
    isAdmin,
    presets,
    measuringPresets,
    records,
    recoveryTasks,
    refreshPresetSizes,
    loadBaseData,
  } = useAppBootstrap({ showToast, t })

  const {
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
  } = useCleanupWorkflow({ showToast, t, localeTag, setDrives })

  const {
    scanningSpaceDrive,
    spaceResultsByDrive,
    spaceMapDriveInit,
    setSpaceMapDriveInit,
    handleScanSpace,
  } = useSpaceMapWorkflow({ showToast, t, localeTag })

  const {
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
  } = useMigrateWorkflow({ showToast, t, loadBaseData, setTab })

  useEffect(() => {
    document.documentElement.classList.remove('dark')
  }, [])

  const lastScanTime = lastScanAt
    ? t('common.todayAt', {
        time: lastScanAt.toLocaleTimeString(localeTag, {
          hour: '2-digit',
          minute: '2-digit',
        }),
      })
    : t('common.neverScanned')

  return (
    <div className="relative h-screen w-screen flex flex-col overflow-hidden bg-gradient-to-br from-[#f2f7ff] via-[#e8f1ff] to-[#f4f9ff] text-slate-800">
      {/* 右上角柔和蓝白极光波浪背景装饰 */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-24 -right-24 w-[620px] h-[420px] rounded-full bg-gradient-to-br from-sky-200/70 via-blue-200/50 to-indigo-100/40 blur-3xl" />
        <div className="absolute top-36 right-1/4 w-[420px] h-[300px] rounded-full bg-cyan-100/50 blur-3xl" />
        <div className="absolute -bottom-24 left-52 w-[480px] h-[260px] rounded-full bg-blue-100/50 blur-3xl" />
      </div>

      {/* 顶部透明浮动标题栏（拖拽 + 最小化/最大化/关闭） */}
      <FloatingTitleBar
        alertCount={security.report?.findings.length ?? 0}
        onOpenSecurity={() => setTab('security')}
        onRefreshAll={() => {
          void loadBaseData()
          showToast(t('toast.refreshed'))
        }}
      />

      {/* 主体：左侧双行导航 + 右侧工作区 */}
      <div className="relative z-10 flex-1 flex min-h-0">
        <AppSidebar
          tab={tab}
          onSelectTab={(key) => {
            if (key === 'migrate') setMigrateSubview('home')
            setTab(key)
          }}
          showBrandProduct={showBrandProduct}
          migrateBadge={records.length > 0 ? records.length : undefined}
          securityBadge={
            security.report && security.report.findings.length > 0
              ? security.report.findings.length
              : undefined
          }
        />

        {/* 右侧主内容滚动区（顶部预留透明标题栏空间 pt-10） */}
        <main className="flex-1 overflow-y-auto px-7 pt-10 pb-6">
          <div className="max-w-[1040px] mx-auto space-y-5">
            <RecoveryBanner recoveryTasks={recoveryTasks} onRecover={handleRecover} />

            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
              >
                {tab === 'cleanup' && (
                  <CleanupPage
                    drives={drives}
                    scansByScope={cleanupScansByScope}
                    scanning={scanningCleanup}
                    scanProgress={cleanupProgress}
                    cleaning={cleaning}
                    isAdmin={isAdmin}
                    onScan={(driveRoot) => void handleScanCleanup(driveRoot)}
                    onClean={(jobs, recycleReview, driveRoot) =>
                      void handleClean(jobs, recycleReview, driveRoot)
                    }
                    onRestartAdmin={() => void handleRestartAdmin()}
                    onDisableHibernation={() => void handleDisableHibernation()}
                    onOpenDiskCleanup={() => void handleOpenDiskCleanup()}
                    onOpenSteamUninstall={(appId) => void handleOpenSteamUninstall(appId)}
                    onNavigate={(nextTab, options) => {
                      if (nextTab === 'spacemap' && options?.drive) {
                        setSpaceMapDriveInit(options.drive)
                      }
                      setTab(nextTab)
                    }}
                  />
                )}

                {tab === 'spacemap' && (
                  <SpaceMapPage
                    drives={drives}
                    initialDrive={spaceMapDriveInit}
                    scanningDrive={scanningSpaceDrive}
                    resultsByDrive={spaceResultsByDrive}
                    onScan={(root) => void handleScanSpace(root)}
                    onPickForMigration={(sourcePath) => {
                      setMigrateSourceInit(sourcePath)
                      setMigrateSubview('create')
                      setTab('migrate')
                    }}
                    onRevealFile={(path) => void handleRevealFile(path)}
                  />
                )}

                {tab === 'migrate' && (
                  <MigrateHubPage
                    subview={migrateSubview}
                    onChangeSubview={setMigrateSubview}
                    drives={drives}
                    presets={presets}
                    measuringPresets={measuringPresets}
                    initialSource={migrateSourceInit}
                    progress={migrationProgress}
                    migrating={migrating}
                    records={records}
                    externalLinks={externalLinks}
                    hasScannedExternal={hasScannedExternal}
                    scanningExternal={scanningExternal}
                    includeSameDriveLinks={includeSameDriveLinks}
                    adoptingPath={adoptingPath}
                    activeOp={activeMigrationOp}
                    opProgress={migrationOpProgress}
                    onRefreshPresetSizes={() => void refreshPresetSizes()}
                    onPrecheck={handlePrecheck}
                    onStartMigrate={handleStartMigrate}
                    onCancelMigrate={handleCancelMigrate}
                    onRefreshRecords={() => void loadBaseData()}
                    onScanExternalLinks={(includeSame) => void handleScanExternalLinks(includeSame)}
                    onAdoptExternalLink={(entry) => void handleAdoptExternalLink(entry)}
                    onRevealPath={(path) => void handleRevealFile(path)}
                    onOpenDirectory={(path) => void handleOpenDirectory(path)}
                    onFreeSpace={(rec) => void handleDeleteBackup(rec)}
                    onRestore={(rec) => void handleRestore(rec)}
                  />
                )}

                {tab === 'security' && (
                  <SecurityPage
                    engineInfo={security.engineInfo}
                    quarantineRecords={security.quarantineRecords}
                    whitelistEntries={security.whitelistEntries}
                    defenderResults={security.defenderResults}
                    verifyingPath={security.verifyingPath}
                    scanning={security.scanning}
                    cancelling={security.cancelling}
                    scanProgress={security.scanProgress}
                    report={security.report}
                    checkpoint={security.checkpoint}
                    intelConfig={security.intelConfig}
                    savingIntelConfig={security.savingIntelConfig}
                    llmConfig={security.llmConfig}
                    savingLlmConfig={security.savingLlmConfig}
                    llmResults={security.llmResults}
                    reviewingLlmId={security.reviewingLlmId}
                    activeReviewModal={security.activeReviewModal}
                    busyId={security.busyId}
                    intelResults={security.intelResults}
                    queryingIntelId={security.queryingIntelId}
                    updatingRules={security.updatingRules}
                    onStartScan={(mode, path) => void security.startScan(mode, path)}
                    onResumeScan={() => void security.resumeScan()}
                    onClearCheckpoint={() => void security.clearCheckpoint()}
                    onSaveIntelConfig={(vt, ha) => security.saveIntelConfig(vt, ha)}
                    onSaveLlmConfig={(ep, model, key) => security.saveLlmConfig(ep, model, key)}
                    onReviewFindingWithLlm={(f) => void security.reviewFindingWithLlm(f)}
                    onOpenReviewModal={(p) => security.setActiveReviewModal(p)}
                    onCancelScan={security.cancelScan}
                    onReloadRules={() => void security.reloadRules()}
                    onOpenRulesDir={() => void security.openRulesDir()}
                    onUpdateCommunityRules={() => void security.updateCommunityRules()}
                    onImportLocalYara={(path) => void security.importLocalYara(path)}
                    onQuarantineFinding={(f) => void security.quarantineFinding(f)}
                    onDismissFinding={(id) => security.dismissFinding(id)}
                    onTrustFinding={(f) => void security.trustFinding(f)}
                    onRemoveWhitelist={(id) => void security.removeWhitelist(id)}
                    onVerifyWithDefender={(f) => void security.verifyWithDefender(f)}
                    onQueryCloudIntel={(f) => void security.queryCloudIntel(f)}
                    onRestoreQuarantine={(id) => void security.restoreQuarantine(id)}
                    onDeleteQuarantine={(id) => void security.deleteQuarantine(id)}
                    onRevealFile={(path) => void handleRevealFile(path)}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>

      <AppStatusBar lastScanTime={lastScanTime} />
      <AppToast toast={toast} />
    </div>
  )
}
