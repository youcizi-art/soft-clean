import { motion } from 'motion/react'
import { ArrowLeft, ArrowRightLeft, ChevronRight, FolderInput, Link2 } from 'lucide-react'
import type {
  DriveSummary,
  ExternalLinkEntry,
  MigrationPreset,
  MigrationProgress,
  MigrationRecord,
  PrecheckReport,
} from '../types'
import { formatBytes } from '../utils/format'
import { Folder3DIcon, Sync3DIcon } from '../components/ModuleIcons'
import { useI18n } from '../i18n'
import { MigratePage } from './MigratePage'
import { MigrationsPage, type ActiveMigrationOp } from './MigrationsPage'

export type MigrateSubview = 'home' | 'create' | 'manage'

interface MigrateHubPageProps {
  subview: MigrateSubview
  onChangeSubview: (view: MigrateSubview) => void
  drives: DriveSummary[]
  presets: MigrationPreset[]
  measuringPresets: boolean
  initialSource: string
  progress: MigrationProgress | null
  migrating: boolean
  records: MigrationRecord[]
  externalLinks: ExternalLinkEntry[]
  hasScannedExternal: boolean
  scanningExternal: boolean
  includeSameDriveLinks: boolean
  adoptingPath: string | null
  activeOp: ActiveMigrationOp | null
  opProgress: MigrationProgress | null
  onRefreshPresetSizes: () => void
  onPrecheck: (sourcePath: string, targetPath: string) => Promise<PrecheckReport>
  onStartMigrate: (params: {
    sourcePath: string
    targetPath: string
    label?: string
    keepBackup: boolean
  }) => Promise<void>
  onCancelMigrate: (sourcePath: string) => void
  onRefreshRecords: () => void
  onScanExternalLinks: (includeSameDrive: boolean) => void
  onAdoptExternalLink: (entry: ExternalLinkEntry) => void
  onRevealPath: (path: string) => void
  onOpenDirectory: (path: string) => void
  onFreeSpace: (record: MigrationRecord) => void
  onRestore: (record: MigrationRecord) => void
}

/**
 * 目录迁移总览：合并「新建迁移」与「迁移管理」入口
 */
export function MigrateHubPage({
  subview,
  onChangeSubview,
  drives,
  presets,
  measuringPresets,
  initialSource,
  progress,
  migrating,
  records,
  externalLinks,
  hasScannedExternal,
  scanningExternal,
  includeSameDriveLinks,
  adoptingPath,
  activeOp,
  opProgress,
  onRefreshPresetSizes,
  onPrecheck,
  onStartMigrate,
  onCancelMigrate,
  onRefreshRecords,
  onScanExternalLinks,
  onAdoptExternalLink,
  onRevealPath,
  onOpenDirectory,
  onFreeSpace,
  onRestore,
}: MigrateHubPageProps) {
  const { t } = useI18n()
  const totalSaved = records.reduce((acc, r) => acc + r.sizeBytes, 0)

  if (subview === 'create') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => onChangeSubview('home')}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {t('migrateHub.back')}
        </button>
        <MigratePage
          drives={drives}
          presets={presets}
          measuringPresets={measuringPresets}
          initialSource={initialSource}
          progress={progress}
          migrating={migrating}
          onRefreshPresetSizes={onRefreshPresetSizes}
          onPrecheck={onPrecheck}
          onStartMigrate={onStartMigrate}
          onCancelMigrate={onCancelMigrate}
        />
      </div>
    )
  }

  if (subview === 'manage') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => onChangeSubview('home')}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {t('migrateHub.back')}
        </button>
        <MigrationsPage
          records={records}
          externalLinks={externalLinks}
          hasScannedExternal={hasScannedExternal}
          scanningExternal={scanningExternal}
          includeSameDriveLinks={includeSameDriveLinks}
          adoptingPath={adoptingPath}
          activeOp={activeOp}
          opProgress={opProgress}
          onRefresh={onRefreshRecords}
          onScanExternalLinks={onScanExternalLinks}
          onAdoptExternalLink={onAdoptExternalLink}
          onRevealPath={onRevealPath}
          onOpenDirectory={onOpenDirectory}
          onFreeSpace={onFreeSpace}
          onRestore={onRestore}
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2 pt-1">
        <h1 className="text-[34px] font-black tracking-tight text-slate-900 leading-[1.18] italic">
          {t('migrateHub.hero.prefix')}
          <span className="bg-gradient-to-r from-indigo-600 to-sky-500 bg-clip-text text-transparent">
            {t('migrateHub.hero.highlight1')}
          </span>
          <br />
          {t('migrateHub.hero.mid')}
          <span className="bg-gradient-to-r from-indigo-600 to-sky-500 bg-clip-text text-transparent">
            {t('migrateHub.hero.highlight2')}
          </span>
          {t('migrateHub.hero.suffix')}
        </h1>
        <p className="text-sm text-slate-600 font-medium">{t('migrateHub.subtitle')}</p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.99 }}
          onClick={() => onChangeSubview('create')}
          className="rounded-3xl bg-gradient-to-br from-[#efeeff] via-[#f4f3ff] to-[#e7e5ff] p-6 text-left cursor-pointer shadow-[0_10px_28px_-14px_rgba(99,102,241,0.35)] hover:shadow-[0_16px_32px_-12px_rgba(99,102,241,0.4)] transition-shadow"
        >
          <div className="flex items-start justify-between gap-3">
            <Folder3DIcon className="w-14 h-14 drop-shadow-sm" />
            <span className="w-8 h-8 rounded-full bg-indigo-500/90 text-white flex items-center justify-center shadow-sm">
              <ChevronRight className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-5 space-y-1.5">
            <div className="flex items-center gap-2">
              <FolderInput className="w-4 h-4 text-indigo-600" />
              <h2 className="text-xl font-extrabold text-slate-900">{t('migrateHub.createTitle')}</h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">{t('migrateHub.createDesc')}</p>
          </div>
          <div className="mt-5 text-xs font-semibold text-indigo-600">{t('migrateHub.createCta')}</div>
        </motion.button>

        <motion.button
          type="button"
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.99 }}
          onClick={() => onChangeSubview('manage')}
          className="rounded-3xl bg-gradient-to-br from-[#e6f6fe] via-[#effaff] to-[#dcf2fd] p-6 text-left cursor-pointer shadow-[0_10px_28px_-14px_rgba(14,165,233,0.3)] hover:shadow-[0_16px_32px_-12px_rgba(14,165,233,0.38)] transition-shadow"
        >
          <div className="flex items-start justify-between gap-3">
            <Sync3DIcon className="w-14 h-14 drop-shadow-sm" />
            <span className="w-8 h-8 rounded-full bg-sky-500/90 text-white flex items-center justify-center shadow-sm">
              <ChevronRight className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-5 space-y-1.5">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-sky-600" />
              <h2 className="text-xl font-extrabold text-slate-900">{t('migrateHub.manageTitle')}</h2>
              {records.length > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-600 text-white font-semibold">
                  {records.length}
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">{t('migrateHub.manageDesc')}</p>
          </div>
          <div className="mt-5 flex items-center justify-between text-xs">
            <span className="font-semibold text-sky-600">{t('migrateHub.manageCta')}</span>
            <span className="inline-flex items-center gap-1 text-slate-500">
              <Link2 className="w-3.5 h-3.5" />
              {records.length > 0
                ? t('migrateHub.saved', { size: formatBytes(totalSaved) })
                : t('migrateHub.noRecords')}
            </span>
          </div>
        </motion.button>
      </section>
    </div>
  )
}
