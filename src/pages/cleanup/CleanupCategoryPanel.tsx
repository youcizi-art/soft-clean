import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Info,
  PowerOff,
  ShieldAlert,
} from 'lucide-react'
import type { CleanupCategory } from '../../types'
import { formatBytes } from '../../utils/format'
import {
  localizeCleanupCategory,
  localizeCleanupItem,
  useI18n,
} from '../../i18n'

interface CleanupCategoryPanelProps {
  cat: CleanupCategory
  idx: number
  expanded: Set<string>
  checkedIds: Set<string>
  onToggleExpand: (id: string) => void
  onToggleItem: (catId: string, itemId: string) => void
  onToggleCategory: (cat: CleanupCategory) => void
  onRestartAdmin: () => void
  onDisableHibernation: () => void
  onOpenDiskCleanup: () => void
  onOpenSteamUninstall: (appId: string) => void
}

export function CleanupCategoryPanel({
  cat,
  idx,
  expanded,
  checkedIds,
  onToggleExpand,
  onToggleItem,
  onToggleCategory,
  onRestartAdmin,
  onDisableHibernation,
  onOpenDiskCleanup,
  onOpenSteamUninstall,
}: CleanupCategoryPanelProps) {
  const { t } = useI18n()
  const isOpen = expanded.has(cat.id)
  const isExternal = cat.action === 'external_only'
  const selectedCount = cat.items.filter((i) => checkedIds.has(`${cat.id}:${i.id}`)).length
  const allChecked = cat.items.length > 0 && selectedCount === cat.items.length
  const L = localizeCleanupCategory(cat, t)

  return (
    <motion.div
      key={cat.id}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(idx * 0.03, 0.2) }}
      className="rounded-2xl border border-blue-100/90 bg-white/90 backdrop-blur-md overflow-hidden shadow-[0_2px_12px_-4px_rgba(37,99,235,0.08)]"
    >
      <div className="flex items-center gap-3 px-4 py-3.5">
        <button
          type="button"
          disabled={cat.items.length === 0}
          onClick={() => onToggleExpand(cat.id)}
          className="text-slate-400 hover:text-blue-600 disabled:opacity-30 cursor-pointer"
        >
          {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>

        {cat.blocked ? (
          <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
        ) : !isExternal ? (
          <input
            type="checkbox"
            checked={allChecked}
            onChange={() => onToggleCategory(cat)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
          />
        ) : (
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
        )}

        <div
          className="flex-1 min-w-0 cursor-pointer"
          onClick={() => cat.items.length > 0 && onToggleExpand(cat.id)}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-slate-800 text-sm">{L.title}</span>
            {cat.requiresAdmin && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                {t('cleanup.needsAdmin')}
              </span>
            )}
            {cat.id === 'leftovers' && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                {t('cleanup.excludedMigrated')}
              </span>
            )}
            {cat.id === 'cn_apps' && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {t('cleanup.keepChatDocs')}
              </span>
            )}
            {cat.id === 'browser_privacy' && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                {t('cleanup.privacySafe')}
              </span>
            )}
            {cat.id === 'usage_traces' && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                {t('cleanup.tracesOnly')}
              </span>
            )}
            {cat.id === 'broken_shortcuts' && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                {t('cleanup.brokenShortcuts')}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 truncate mt-0.5">{L.description}</p>
        </div>

        {cat.blocked ? (
          <button
            type="button"
            onClick={onRestartAdmin}
            className="text-xs px-3 py-1.5 rounded-full border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 shrink-0 cursor-pointer"
          >
            {t('cleanup.restartAsAdmin')}
          </button>
        ) : cat.id === 'winold' ? (
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenDiskCleanup}
              className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t('cleanup.systemDiskCleanup')}
            </button>
            <span className="text-sm font-bold text-slate-800 tabular-nums">
              {formatBytes(cat.totalBytes)}
            </span>
          </div>
        ) : cat.id === 'hibernation' ? (
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onDisableHibernation}
              className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
            >
              <PowerOff className="w-3.5 h-3.5" />
              {t('cleanup.disableHibernation')}
            </button>
            <span className="text-sm font-bold text-slate-800 tabular-nums">
              {formatBytes(cat.totalBytes)}
            </span>
          </div>
        ) : (
          <span className="text-sm font-bold text-slate-800 tabular-nums shrink-0">
            {formatBytes(cat.totalBytes)}
          </span>
        )}
      </div>

      {L.note && (
        <div className="px-11 py-2 border-t border-slate-100 bg-amber-50/60 text-[11px] text-amber-800 flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>{L.note}</span>
        </div>
      )}

      <AnimatePresence initial={false}>
        {isOpen && cat.items.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="border-t border-slate-100 bg-slate-50/70 divide-y divide-slate-100 overflow-hidden"
          >
            {cat.items.map((item) => {
              const key = `${cat.id}:${item.id}`
              const LI = localizeCleanupItem(item, t)
              return (
                <div key={key} className="flex items-center gap-3 px-11 py-2.5 text-xs">
                  {!isExternal && (
                    <input
                      type="checkbox"
                      checked={checkedIds.has(key)}
                      onChange={() => onToggleItem(cat.id, item.id)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-slate-800 font-medium truncate">{LI.name}</div>
                    <div className="text-slate-400 truncate mt-0.5">{item.paths[0]}</div>
                  </div>
                  <span className="text-slate-500 shrink-0">{LI.detail}</span>
                  {item.appId && (
                    <button
                      type="button"
                      onClick={() => onOpenSteamUninstall(item.appId!)}
                      className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-blue-50 text-blue-700 hover:bg-blue-100 shrink-0 cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      {t('cleanup.steamUninstall')}
                    </button>
                  )}
                  <span className="font-semibold text-slate-700 tabular-nums shrink-0 w-18 text-right">
                    {formatBytes(item.sizeBytes)}
                  </span>
                </div>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
