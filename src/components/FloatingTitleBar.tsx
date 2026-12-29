import { useEffect, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Bell, Copy, Menu, Minus, Square, X } from 'lucide-react'
import { useI18n } from '../i18n'

interface FloatingTitleBarProps {
  onOpenSecurity?: () => void
  onRefreshAll?: () => void
  alertCount?: number
}

/**
 * 透明浮动顶部工具条：
 * - 背景完全透明，直接浮在极光蓝白画布之上
 * - 空白处支持按住拖动窗口、双击切换最大化
 * - 右上角提供通知、刷新、最小化、最大化/还原、关闭按钮
 */
export function FloatingTitleBar({
  onOpenSecurity,
  onRefreshAll,
  alertCount = 0,
}: FloatingTitleBarProps) {
  const { t } = useI18n()
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    const win = getCurrentWindow()
    void win.isMaximized().then(setMaximized).catch(() => {})
    const unlistenPromise = win.onResized(() => {
      void win.isMaximized().then(setMaximized).catch(() => {})
    })
    return () => {
      void unlistenPromise.then((fn) => fn()).catch(() => {})
    }
  }, [])

  const handleMinimize = () => {
    void getCurrentWindow().minimize()
  }

  const handleToggleMaximize = async () => {
    const win = getCurrentWindow()
    await win.toggleMaximize()
    setMaximized(await win.isMaximized())
  }

  const handleClose = () => {
    void getCurrentWindow().close()
  }

  return (
    <header className="pointer-events-none fixed top-0 left-0 right-0 z-50 h-11 flex items-center justify-between select-none">
      {/* 透明拖拽区（覆盖标题栏大部分空白） */}
      <div
        data-tauri-drag-region
        onDoubleClick={() => void handleToggleMaximize()}
        className="pointer-events-auto flex-1 h-full"
      />

      {/* 右上角透明悬浮操作图标组 */}
      <div className="pointer-events-auto flex items-center gap-0.5 pr-2.5 h-full">
        <button
          type="button"
          onClick={onOpenSecurity}
          title={t('titleBar.securityAlerts')}
          className="relative w-8 h-8 rounded-full flex items-center justify-center text-slate-600 hover:bg-white/60 hover:text-blue-600 transition-colors cursor-pointer"
        >
          <Bell className="w-4 h-4 stroke-[1.8]" />
          {alertCount > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white" />
          )}
        </button>

        <button
          type="button"
          onClick={onRefreshAll}
          title={t('titleBar.refreshAll')}
          className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 hover:bg-white/60 hover:text-blue-600 transition-colors cursor-pointer"
        >
          <Menu className="w-4 h-4 stroke-[1.8]" />
        </button>

        <div className="w-px h-3.5 bg-slate-300/60 mx-1" />

        <button
          type="button"
          onClick={handleMinimize}
          title={t('titleBar.minimize')}
          className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 hover:bg-white/70 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <Minus className="w-4 h-4 stroke-[1.8]" />
        </button>

        <button
          type="button"
          onClick={() => void handleToggleMaximize()}
          title={maximized ? t('titleBar.restore') : t('titleBar.maximize')}
          className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 hover:bg-white/70 hover:text-slate-900 transition-colors cursor-pointer"
        >
          {maximized ? (
            <Copy className="w-3.5 h-3.5 stroke-[1.8]" />
          ) : (
            <Square className="w-3.5 h-3.5 stroke-[1.8]" />
          )}
        </button>

        <button
          type="button"
          onClick={handleClose}
          title={t('titleBar.close')}
          className="w-8 h-8 rounded-full flex items-center justify-center text-slate-600 hover:bg-rose-500 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4 stroke-[1.8]" />
        </button>
      </div>
    </header>
  )
}
