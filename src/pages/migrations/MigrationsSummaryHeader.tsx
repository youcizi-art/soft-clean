import { Loader2, Radar, RefreshCw } from 'lucide-react'
import { formatBytes } from '../../utils/format'
import { CountUp } from '../../components/MotionPrimitives'
import { useI18n } from '../../i18n'
import type { ActiveMigrationOp } from './types'

interface MigrationsSummaryHeaderProps {
  totalSaved: number
  recordsCount: number
  pendingFreeBytes: number
  externalLinksCount: number
  scanningExternal: boolean
  activeOp: ActiveMigrationOp | null
  includeSameDriveLinks: boolean
  activeTab: 'managed' | 'external'
  onActiveTabChange: (tab: 'managed' | 'external') => void
  onRefresh: () => void
  triggerExternalScan: (includeSame: boolean) => void
}

/**
 * 顶部累计减负汇总卡片 + 子标签切换栏
 */
export function MigrationsSummaryHeader({
  totalSaved,
  recordsCount,
  pendingFreeBytes,
  externalLinksCount,
  scanningExternal,
  activeOp,
  includeSameDriveLinks,
  activeTab,
  onActiveTabChange,
  onRefresh,
  triggerExternalScan,
}: MigrationsSummaryHeaderProps) {
  const { t } = useI18n()

  return (
    <>
      {/* 顶部累计减负汇总卡片 */}
      <div className="flex items-center justify-between flex-wrap gap-4 rounded-3xl border border-white/90 bg-white/85 backdrop-blur-xl p-6 shadow-[0_12px_36px_-18px_rgba(37,99,235,0.22)]">
        <div>
          <div className="text-xs font-medium text-slate-500">{t('migrations.transferred')}</div>
          <div className="flex items-baseline gap-3 mt-1 flex-wrap">
            <CountUp
              value={totalSaved}
              formatter={formatBytes}
              className="text-4xl font-extrabold text-slate-900 tabular-nums"
            />
            <span className="text-xs text-slate-500">
              {t('migrations.managedCount', { count: recordsCount })}
            </span>
            {pendingFreeBytes > 0 && (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                {t('migrations.pendingFree', { size: formatBytes(pendingFreeBytes) })}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={scanningExternal || Boolean(activeOp)}
            onClick={() => triggerExternalScan(includeSameDriveLinks)}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-blue-500/25 hover:from-sky-600 hover:to-blue-700 disabled:opacity-50 cursor-pointer"
          >
            {scanningExternal ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Radar className="w-3.5 h-3.5" />
            )}
            {scanningExternal ? t('migrations.scanningLinks') : t('migrations.scanLinks')}
          </button>
          <button
            type="button"
            disabled={Boolean(activeOp)}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t('migrations.refreshStatus')}
          </button>
        </div>
      </div>

      {/* 子标签切换栏：CizhenyuClean 托管 / 外部发现 */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white/80 border border-slate-200/80 p-1 shadow-sm">
          <button
            type="button"
            onClick={() => onActiveTabChange('managed')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'managed'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('migrations.managedTab', { count: recordsCount })}
          </button>
          <button
            type="button"
            onClick={() => onActiveTabChange('external')}
            className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
              activeTab === 'external'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('migrations.externalTab', { count: externalLinksCount })}
          </button>
        </div>

        {activeTab === 'external' && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSameDriveLinks}
              disabled={scanningExternal}
              onChange={(e) => triggerExternalScan(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>{t('migrations.includeSameDrive')}</span>
          </label>
        )}
      </div>
    </>
  )
}
