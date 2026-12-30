import {
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  Loader2,
  PlusCircle,
  Radar,
} from 'lucide-react'
import type { ExternalLinkEntry, MigrationStatus } from '../../types'
import { formatBytes } from '../../utils/format'
import { ScanBeam, SpotlightCard } from '../../components/MotionPrimitives'
import { useI18n } from '../../i18n'
import type { ActiveMigrationOp } from './types'

interface ExternalLinksPanelProps {
  statusMeta: Record<MigrationStatus, { label: string; className: string }>
  externalLinks: ExternalLinkEntry[]
  hasScannedExternal: boolean
  scanningExternal: boolean
  includeSameDriveLinks: boolean
  adoptingPath: string | null
  activeOp: ActiveMigrationOp | null
  onAdoptExternalLink: (entry: ExternalLinkEntry) => void
  onRevealPath: (path: string) => void
  onOpenDirectory: (path: string) => void
  triggerExternalScan: (includeSame: boolean) => void
}

/**
 * 外部发现的连接列表面板
 */
export function ExternalLinksPanel({
  statusMeta,
  externalLinks,
  hasScannedExternal,
  scanningExternal,
  includeSameDriveLinks,
  adoptingPath,
  activeOp,
  onAdoptExternalLink,
  onRevealPath,
  onOpenDirectory,
  triggerExternalScan,
}: ExternalLinksPanelProps) {
  const { t } = useI18n()

  return (
    <div className="space-y-3">
      {scanningExternal ? (
        <div className="rounded-3xl border border-blue-100 bg-white/80 py-14 px-8 text-center space-y-4">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
          <div>
            <div className="text-sm font-bold text-slate-800">
              {t('migrations.scanningExternal')}
            </div>
            <p className="text-xs text-slate-500 mt-1">{t('migrations.scanningExternalHint')}</p>
          </div>
          <div className="max-w-sm mx-auto">
            <ScanBeam active />
          </div>
        </div>
      ) : !hasScannedExternal ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/75 py-16 text-center space-y-3">
          <Radar className="w-9 h-9 text-sky-400 mx-auto" />
          <div>
            <div className="text-sm font-bold text-slate-800">{t('migrations.findExternal')}</div>
            <p className="text-xs text-slate-500 mt-1">{t('migrations.findExternalHint')}</p>
          </div>
          <button
            type="button"
            onClick={() => triggerExternalScan(includeSameDriveLinks)}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-2 text-xs font-bold text-white shadow-md shadow-blue-500/25 hover:from-sky-600 hover:to-blue-700 cursor-pointer"
          >
            <Radar className="w-3.5 h-3.5" />
            {t('migrations.scanNow')}
          </button>
        </div>
      ) : externalLinks.length === 0 ? (
        <div className="rounded-3xl border border-emerald-200/80 bg-emerald-50/50 py-14 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
          <div className="text-sm font-bold text-slate-800">
            {t('migrations.noneFound', {
              scope: includeSameDriveLinks ? '' : t('migrations.crossDriveScope'),
            })}
          </div>
          <p className="text-xs text-slate-500">
            {includeSameDriveLinks
              ? t('migrations.noneFoundSame')
              : t('migrations.noneFoundCross')}
          </p>
        </div>
      ) : (
        externalLinks.map((item) => {
          const meta = statusMeta[item.status]
          const isAdopting = adoptingPath === item.sourcePath
          return (
            <SpotlightCard
              key={item.sourcePath}
              className="rounded-2xl border border-sky-100 bg-white/90 backdrop-blur-xl p-4 shadow-[0_4px_18px_-8px_rgba(14,165,233,0.14)]"
            >
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm text-slate-900">{item.label}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                      {item.linkType === 'junction'
                        ? t('migrations.externalJunction')
                        : t('migrations.externalSymlink')}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        item.isCrossDrive
                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          : 'bg-slate-50 text-slate-500 border border-slate-200'
                      }`}
                    >
                      {item.isCrossDrive
                        ? t('migrations.crossRedirect')
                        : t('migrations.sameDriveLink')}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-semibold ${meta.className}`}
                    >
                      {item.status === 'healthy' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      {meta.label}
                    </span>
                    {item.sizeBytes > 0 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200/80 tabular-nums">
                        {formatBytes(item.sizeBytes)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-slate-500 min-w-0">
                    <span className="shrink-0">{t('migrations.originalPath')}</span>
                    <button
                      type="button"
                      onClick={() => onOpenDirectory(item.sourcePath)}
                      title={t('migrations.openDirTitle', { path: item.sourcePath })}
                      className="min-w-0 truncate text-left text-slate-700 hover:text-blue-600 hover:underline cursor-pointer transition-colors"
                    >
                      {item.sourcePath}
                    </button>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-slate-500 min-w-0">
                    <span className="shrink-0">{t('migrations.realStorage')}</span>
                    <button
                      type="button"
                      onClick={() => onOpenDirectory(item.targetPath)}
                      title={t('migrations.openDirTitle', { path: item.targetPath })}
                      className="min-w-0 truncate text-left text-blue-600 hover:text-blue-700 hover:underline cursor-pointer transition-colors"
                    >
                      {item.targetPath}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onRevealPath(item.sourcePath)}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    {t('migrations.revealSource')}
                  </button>
                  {item.status === 'healthy' && (
                    <button
                      type="button"
                      onClick={() => onRevealPath(item.targetPath)}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      {t('migrations.revealTarget')}
                    </button>
                  )}
                  {item.canAdopt && (
                    <button
                      type="button"
                      disabled={Boolean(adoptingPath) || Boolean(activeOp)}
                      onClick={() => onAdoptExternalLink(item)}
                      title={t('migrations.adoptTitle')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#2574fc] to-[#1a5df5] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-500/25 hover:from-blue-600 hover:to-blue-700 disabled:opacity-50 cursor-pointer"
                    >
                      {isAdopting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <PlusCircle className="w-3.5 h-3.5" />
                      )}
                      {isAdopting ? t('migrations.adopting') : t('migrations.adopt')}
                    </button>
                  )}
                </div>
              </div>
            </SpotlightCard>
          )
        })
      )}
    </div>
  )
}
