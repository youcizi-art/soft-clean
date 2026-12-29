import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Rocket,
  ShieldCheck,
} from 'lucide-react'
import type {
  CleanJob,
  CleanResult,
  CleanupCategory,
  CleanupScanProgress,
  DriveSummary,
  ExternalLinkEntry,
  JournalEntry,
  MigrationPreset,
  MigrationProgress,
  MigrationRecord,
  PrecheckReport,
  SpaceScanResult,
} from './types'
import { CleanupPage, type ScopedCleanupScan } from './pages/CleanupPage'
import { SpaceMapPage, type CachedSpaceScan } from './pages/SpaceMapPage'
import { MigrateHubPage, type MigrateSubview } from './pages/MigrateHubPage'
import type { ActiveMigrationOp } from './pages/MigrationsPage'
import { formatBytes } from './utils/format'
import { SecurityPage } from './pages/SecurityPage'
import { useSecurityScan } from './hooks/useSecurityScan'
import { FloatingTitleBar } from './components/FloatingTitleBar'
import { LanguageSwitcher } from './components/LanguageSwitcher'
import {
  BrandShieldLogo,
  Broom3DIcon,
  Folder3DIcon,
  MapPin3DIcon,
  Shield3DIcon,
} from './components/ModuleIcons'
import { localizeError, useI18n } from './i18n'

export type TabKey = 'cleanup' | 'spacemap' | 'migrate' | 'security'

export default function App() {
  const { t, localeTag } = useI18n()
  const [tab, setTab] = useState<TabKey>('cleanup')
  const [lastScanAt, setLastScanAt] = useState<Date | null>(null)

  const [drives, setDrives] = useState<DriveSummary[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [cleanupScansByScope, setCleanupScansByScope] = useState<Record<string, ScopedCleanupScan>>(
    {},
  )
  const [scanningCleanup, setScanningCleanup] = useState(false)
  const [cleanupProgress, setCleanupProgress] = useState<CleanupScanProgress | null>(null)
  const [cleaning, setCleaning] = useState(false)

  const [scanningSpaceDrive, setScanningSpaceDrive] = useState<string | null>(null)
  const [spaceResultsByDrive, setSpaceResultsByDrive] = useState<Record<string, CachedSpaceScan>>(
    {},
  )

  const [presets, setPresets] = useState<MigrationPreset[]>([])
  const [measuringPresets, setMeasuringPresets] = useState(false)
  const [migrateSourceInit, setMigrateSourceInit] = useState('')
  const [migrateSubview, setMigrateSubview] = useState<MigrateSubview>('home')
  const [spaceMapDriveInit, setSpaceMapDriveInit] = useState<string | null>(null)
  const [migrating, setMigrating] = useState(false)
  const [migrationProgress, setMigrationProgress] = useState<MigrationProgress | null>(null)

  const [records, setRecords] = useState<MigrationRecord[]>([])
  const [externalLinks, setExternalLinks] = useState<ExternalLinkEntry[]>([])
  const [hasScannedExternal, setHasScannedExternal] = useState(false)
  const [scanningExternal, setScanningExternal] = useState(false)
  const [includeSameDriveLinks, setIncludeSameDriveLinks] = useState(false)
  const [adoptingPath, setAdoptingPath] = useState<string | null>(null)
  const [activeMigrationOp, setActiveMigrationOp] = useState<ActiveMigrationOp | null>(null)
  const [migrationOpProgress, setMigrationOpProgress] = useState<MigrationProgress | null>(null)
  const [recoveryTasks, setRecoveryTasks] = useState<JournalEntry[]>([])
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const activeCleanupDriveRef = useRef<string | null>(null)

  useEffect(() => {
    document.documentElement.classList.remove('dark')
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 4000)
  }, [])

  const security = useSecurityScan({ onNotify: showToast })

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
    const unlistenMigration = listen<MigrationProgress>('migration-progress', (event) => {
      setMigrationProgress(event.payload)
    })
    const unlistenMigrationOp = listen<MigrationProgress>('migration-op-progress', (event) => {
      setMigrationOpProgress(event.payload)
    })
    const unlistenCleanup = listen<CleanupScanProgress>('cleanup-scan-progress', (event) => {
      setCleanupProgress(event.payload)
    })
    return () => {
      void unlistenMigration.then((fn) => fn())
      void unlistenMigrationOp.then((fn) => fn())
      void unlistenCleanup.then((fn) => fn())
    }
  }, [loadBaseData])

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

  const lastScanTime = lastScanAt
    ? t('common.todayAt', {
        time: lastScanAt.toLocaleTimeString(localeTag, {
          hour: '2-digit',
          minute: '2-digit',
        }),
      })
    : t('common.neverScanned')

  const navItems: {
    key: TabKey
    label: string
    subtitle: string
    icon: ReactNode
    gradient: string
    arrowBg: string
    badge?: number
  }[] = [
    {
      key: 'cleanup',
      label: t('nav.cleanup'),
      subtitle: t('nav.cleanupSub'),
      icon: <Broom3DIcon className="w-9 h-9" />,
      gradient: 'from-[#e9f2ff] via-[#f1f6ff] to-[#e4efff]',
      arrowBg: 'bg-blue-500/85',
    },
    {
      key: 'spacemap',
      label: t('nav.spaceMap'),
      subtitle: t('nav.spaceMapSub'),
      icon: <MapPin3DIcon className="w-9 h-9" />,
      gradient: 'from-[#e6faf6] via-[#effcf9] to-[#dcf7f0]',
      arrowBg: 'bg-teal-500/85',
    },
    {
      key: 'migrate',
      label: t('nav.migrate'),
      subtitle: t('nav.migrateSub'),
      icon: <Folder3DIcon className="w-9 h-9" />,
      gradient: 'from-[#efeeff] via-[#f4f3ff] to-[#e7e5ff]',
      arrowBg: 'bg-indigo-500/85',
      badge: records.length > 0 ? records.length : undefined,
    },
    {
      key: 'security',
      label: t('nav.security'),
      subtitle: t('nav.securitySub'),
      icon: <Shield3DIcon className="w-9 h-9" />,
      gradient: 'from-[#fff3e6] via-[#fff7ef] to-[#ffebd6]',
      arrowBg: 'bg-orange-400/90',
      badge:
        security.report && security.report.findings.length > 0
          ? security.report.findings.length
          : undefined,
    },
  ]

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
        {/* 左侧导航：对齐空间清理模块卡片风格 */}
        <aside className="w-[212px] shrink-0 bg-white/75 backdrop-blur-2xl border-r border-blue-100/90 flex flex-col justify-between pt-4 pb-3 px-3">
          <div>
            <div
              data-tauri-drag-region
              className="flex items-center gap-2.5 px-2.5 pb-4 pt-1 cursor-default"
            >
              <BrandShieldLogo className="w-9 h-9 shrink-0 rounded-xl drop-shadow-sm" />
              <div className="leading-tight">
                <div className="text-[17px] font-extrabold tracking-tight text-slate-800">
                  {t('brand.name')}
                </div>
                <div className="text-[10px] font-medium text-blue-500/80 tracking-wide">
                  {t('brand.product')}
                </div>
              </div>
            </div>

            <nav className="space-y-2">
              {navItems.map((item) => {
                const active = tab === item.key
                return (
                  <motion.button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (item.key === 'migrate') setMigrateSubview('home')
                      setTab(item.key)
                    }}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className={`relative w-full overflow-hidden rounded-2xl border bg-gradient-to-br ${item.gradient} p-2.5 text-left cursor-pointer transition-shadow ${
                      active
                        ? 'border-blue-300/90 shadow-[0_10px_22px_-8px_rgba(37,99,235,0.28)] ring-1 ring-blue-400/30'
                        : 'border-white/90 shadow-[0_4px_14px_-8px_rgba(37,99,235,0.12)] hover:shadow-[0_10px_22px_-8px_rgba(37,99,235,0.2)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="shrink-0 drop-shadow-sm">{item.icon}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13px] font-extrabold text-slate-800 leading-tight truncate">
                            {item.label}
                          </span>
                          {item.badge !== undefined && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-600 text-white font-semibold leading-none shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5 truncate leading-tight">
                          {item.subtitle}
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full ${item.arrowBg} text-white flex items-center justify-center shrink-0 shadow-sm ${
                          active ? 'scale-110' : ''
                        }`}
                      >
                        <ChevronRight className="w-3 h-3" />
                      </span>
                    </div>
                  </motion.button>
                )
              })}
            </nav>
          </div>

          <div className="space-y-2.5">
            <LanguageSwitcher />
            <div
              onClick={() => setTab('cleanup')}
              className="relative overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-[#eef5ff] via-[#e4f0ff] to-[#dff5ff] p-3.5 cursor-pointer group hover:shadow-md hover:shadow-blue-200/50 transition-all"
            >
              <div className="flex items-center gap-2.5 relative z-10">
                <div className="w-8 h-8 rounded-full bg-white/90 text-blue-600 flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                  <Rocket className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-800">{t('nav.smoother')}</div>
                  <div className="text-[10px] text-slate-500">{t('nav.startHere')}</div>
                </div>
              </div>
              <div className="pointer-events-none absolute -bottom-3 -right-3 w-16 h-16 rounded-full bg-gradient-to-tr from-cyan-300/40 to-blue-400/30 blur-md" />
            </div>
          </div>
        </aside>

        {/* 右侧主内容滚动区（顶部预留透明标题栏空间 pt-10） */}
        <main className="flex-1 overflow-y-auto px-7 pt-10 pb-6">
          <div className="max-w-[1040px] mx-auto space-y-5">
            {recoveryTasks.map((task) => (
              <div
                key={task.taskId}
                className="rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3 flex items-center justify-between gap-4 shadow-sm"
              >
                <div className="flex items-center gap-2.5 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    {t('recovery.detected', {
                      label: task.label,
                      path: task.sourcePath,
                      state: task.state,
                    })}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleRecover(task.taskId, 'rollback')}
                    className="text-xs px-3 py-1 rounded-full border border-amber-300 bg-white text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    {t('recovery.rollback')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRecover(task.taskId, 'finish')}
                    className="text-xs px-3 py-1 rounded-full bg-amber-600 text-white hover:bg-amber-700 cursor-pointer"
                  >
                    {t('recovery.continue')}
                  </button>
                </div>
              </div>
            ))}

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
                    scanProgress={security.scanProgress}
                    report={security.report}
                    busyId={security.busyId}
                    intelResults={security.intelResults}
                    queryingIntelId={security.queryingIntelId}
                    updatingRules={security.updatingRules}
                    onStartScan={(mode, path) => void security.startScan(mode, path)}
                    onCancelScan={security.cancelScan}
                    onReloadRules={() => void security.reloadRules()}
                    onOpenRulesDir={() => void security.openRulesDir()}
                    onUpdateCommunityRules={() => void security.updateCommunityRules()}
                    onImportLocalYara={(path) => void security.importLocalYara(path)}
                    onQuarantineFinding={(f) => void security.quarantineFinding(f)}
                    onTrustFinding={(f) => void security.trustFinding(f)}
                    onRemoveWhitelist={(id) => void security.removeWhitelist(id)}
                    onVerifyWithDefender={(path) => void security.verifyWithDefender(path)}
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

      {/* 底部全局状态栏（还原设计图底栏） */}
      <footer className="relative z-20 h-9 shrink-0 bg-white/80 backdrop-blur-xl border-t border-blue-100/90 px-5 flex items-center justify-between text-xs text-slate-600">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            {t('status.good')}
          </span>
          <span className="text-slate-300">|</span>
          <span className="text-slate-500">{t('status.lastScan', { time: lastScanTime })}</span>
        </div>

        <div className="flex items-center gap-5">
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
            {t('status.realtimeProtection')}
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            {t('status.handleGuard')}
          </span>
        </div>
      </footer>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="fixed bottom-12 right-5 z-50 rounded-xl bg-slate-900/90 text-white px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
