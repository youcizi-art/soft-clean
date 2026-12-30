import { CheckCircle2, Clock, ShieldCheck } from 'lucide-react'
import { useI18n } from '../i18n'

interface AppStatusBarProps {
  lastScanTime: string
}

export function AppStatusBar({ lastScanTime }: AppStatusBarProps) {
  const { t } = useI18n()

  return (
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
  )
}
