import { motion } from 'motion/react'
import {
  CheckCircle2,
  ChevronRight,
  HardDrive,
  RefreshCw,
  Search,
} from 'lucide-react'
import type { DriveSummary } from '../../types'
import type { TabKey } from '../../types/navigation'
import { formatBytes } from '../../utils/format'
import { ShimmerButton } from '../../components/MotionPrimitives'
import { HeroIllustration } from '../../components/HeroIllustration'
import { Drive3DIcon } from '../../components/ModuleIcons'
import { useI18n } from '../../i18n'
import type { ScopedCleanupScan } from './types'

interface CleanupHomeViewProps {
  drives: DriveSummary[]
  scansByScope: Record<string, ScopedCleanupScan>
  scanning: boolean
  cleaning: boolean
  isAdmin: boolean
  hasScanned: boolean
  categoriesLength: number
  totalFoundBytes: number
  selectedDriveRoot: string | null
  selectedDriveLetter: string | null
  selectedDrive: DriveSummary | null
  scanDriveLabel: string
  rescanDriveLabel: string
  onEnterScanAndStart: () => void
  onViewScan: () => void
  onToggleDriveSelect: (root: string) => void
  onNavigate: (tab: TabKey, options?: { drive?: string }) => void
}

export function CleanupHomeView({
  drives,
  scansByScope,
  scanning,
  cleaning,
  isAdmin,
  hasScanned,
  categoriesLength,
  totalFoundBytes,
  selectedDriveRoot,
  selectedDriveLetter,
  selectedDrive,
  scanDriveLabel,
  rescanDriveLabel,
  onEnterScanAndStart,
  onViewScan,
  onToggleDriveSelect,
  onNavigate,
}: CleanupHomeViewProps) {
  const { t } = useI18n()

  return (
    <div className="space-y-5">
      <section className="flex flex-col md:flex-row items-center justify-between gap-4 pt-1 pb-2">
        <div className="space-y-4 flex-1">
          <div className="space-y-1">
            <h1 className="text-[34px] font-black tracking-tight text-slate-900 leading-[1.18] italic">
              {t('cleanup.hero.prefix')}
              <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
                {t('cleanup.hero.highlight1')}
              </span>
              <br />
              {t('cleanup.hero.mid')}
              <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
                {t('cleanup.hero.highlight2')}
              </span>
              {t('cleanup.hero.suffix')}
            </h1>
            <div className="flex items-center gap-2 text-sm text-slate-600 pt-1.5 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                {t('cleanup.tagline')}
                {isAdmin && (
                  <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold">
                    {t('cleanup.adminMode')}
                  </span>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1 flex-wrap">
            {!hasScanned ? (
              <ShimmerButton
                disabled={scanning || cleaning}
                onClick={onEnterScanAndStart}
                className="rounded-full px-8 py-3.5 text-base font-bold from-[#3490ff] via-[#2574fc] to-[#1a5df5] shadow-[0_10px_26px_-6px_rgba(37,116,252,0.55)]"
              >
                <Search className="w-5 h-5" />
                {scanDriveLabel}
                <ChevronRight className="w-4 h-4 ml-0.5" />
              </ShimmerButton>
            ) : (
              <>
                <ShimmerButton
                  disabled={cleaning}
                  onClick={onViewScan}
                  className={`rounded-full px-7 py-3 text-sm font-bold ${
                    categoriesLength === 0
                      ? 'from-emerald-500 via-teal-500 to-cyan-500 shadow-[0_10px_24px_-6px_rgba(16,185,129,0.45)]'
                      : 'from-[#2574fc] via-[#1d63eb] to-[#1a5df5] shadow-[0_10px_24px_-6px_rgba(37,116,252,0.5)]'
                  }`}
                >
                  {categoriesLength === 0 ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <HardDrive className="w-4 h-4" />
                  )}
                  {categoriesLength === 0
                    ? selectedDriveLetter
                      ? t('cleanup.viewReportCleanDrive', { letter: selectedDriveLetter })
                      : t('cleanup.viewReportClean')
                    : selectedDriveLetter
                      ? t('cleanup.viewResultDrive', {
                          letter: selectedDriveLetter,
                          size: formatBytes(totalFoundBytes),
                        })
                      : t('cleanup.viewResult', { size: formatBytes(totalFoundBytes) })}
                </ShimmerButton>
                <button
                  type="button"
                  disabled={scanning || cleaning}
                  onClick={onEnterScanAndStart}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-blue-200 bg-white/90 px-7 py-3 text-sm font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer shadow-[0_10px_24px_-6px_rgba(37,116,252,0.18)]"
                >
                  <RefreshCw className="w-4 h-4" />
                  {rescanDriveLabel}
                </button>
              </>
            )}
          </div>
          {selectedDriveLetter && (
            <p className="text-xs text-blue-600 font-medium">
              {t('cleanup.selectedHint', {
                letter: selectedDriveLetter,
                label: selectedDrive?.label ? ` · ${selectedDrive.label}` : '',
              })}
            </p>
          )}
        </div>

        <HeroIllustration scanning={scanning || cleaning} />
      </section>

      <section className="rounded-2xl border border-white/90 bg-white/75 backdrop-blur-xl p-4 shadow-[0_6px_24px_-10px_rgba(37,99,235,0.12)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
              <HardDrive className="w-3.5 h-3.5" />
            </span>
            {t('cleanup.diskInfo')}
            <span className="text-[11px] font-medium text-slate-400">
              {selectedDriveLetter
                ? t('cleanup.driveSelected', { letter: selectedDriveLetter })
                : t('cleanup.driveUnselected')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('spacemap')}
            className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-500 hover:text-blue-600 cursor-pointer transition-colors rounded-full px-2 py-1"
          >
            {t('cleanup.moreDiskInfo')}
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {drives.map((drive) => {
            const pct = drive.totalBytes > 0 ? (drive.usedBytes / drive.totalBytes) * 100 : 0
            const isSystem = drive.root.toUpperCase().startsWith('C:')
            const lowSpace = pct >= 85
            const active = selectedDriveRoot === drive.root
            const driveScanned = Boolean(scansByScope[drive.root])
            const letter = drive.root.slice(0, 2)
            return (
              <button
                key={drive.root}
                type="button"
                onClick={() => onToggleDriveSelect(drive.root)}
                className={`rounded-xl bg-white/95 p-3.5 text-left transition-all cursor-pointer space-y-2.5 ${
                  active
                    ? 'ring-2 ring-blue-400/70 shadow-[0_8px_20px_-8px_rgba(37,99,235,0.35)]'
                    : 'border border-slate-200/80 hover:border-blue-300 hover:shadow-md hover:shadow-blue-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {driveScanned && (
                      <span
                        title={t('cleanup.cachedTitle')}
                        className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                      />
                    )}
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {drive.label
                        ? t('common.labeledDisk', { label: drive.label, letter })
                        : t('common.localDisk', { letter })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {active && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-600 text-white">
                        {t('common.selected')}
                      </span>
                    )}
                    {isSystem && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-600">
                        {t('common.ssd')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <Drive3DIcon isSystem={isSystem} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-slate-900 tabular-nums truncate">
                      {formatBytes(drive.usedBytes)}{' '}
                      <span className="font-normal text-slate-400">
                        / {formatBytes(drive.totalBytes)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, pct)}%` }}
                        transition={{ duration: 0.65, ease: 'easeOut' }}
                        className={`h-full rounded-full ${
                          lowSpace
                            ? 'bg-gradient-to-r from-orange-400 to-rose-500'
                            : 'bg-gradient-to-r from-blue-500 to-sky-400'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>{t('common.usedPct', { pct: pct.toFixed(1) })}</span>
                  <span className={active ? 'text-blue-600 font-semibold' : 'text-slate-400'}>
                    {active ? t('common.clickToDeselect') : drive.fileSystem || t('common.ntfs')}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
