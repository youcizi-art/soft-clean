import { motion } from 'motion/react'
import { CheckCircle2, Sparkles } from 'lucide-react'
import { formatBytes } from '../utils/format'
import { CountUp } from './MotionPrimitives'

interface SonarScannerProps {
  mode: 'idle' | 'scanning' | 'ready' | 'cleaning' | 'done'
  bytes: number
  subtitle: string
  progressPct?: number
}

/**
 * 星环声呐扫描引擎（CleanMyMac / 商业级桌面清理核心视觉锚点）
 */
export function SonarScanner({ mode, bytes, subtitle, progressPct = 0 }: SonarScannerProps) {
  const isBusy = mode === 'scanning' || mode === 'cleaning'
  const isDone = mode === 'done'

  const ringStroke = isDone
    ? 'url(#sonarGradDone)'
    : isBusy
      ? 'url(#sonarGradActive)'
      : 'url(#sonarGradIdle)'

  return (
    <div className="relative flex items-center justify-center w-52 h-52 shrink-0 select-none">
      {/* 扩散脉冲波纹 */}
      {isBusy && (
        <>
          <motion.div
            className="absolute inset-2 rounded-full border border-cyan-400/40"
            initial={{ scale: 0.85, opacity: 0.8 }}
            animate={{ scale: 1.28, opacity: 0 }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
          />
          <motion.div
            className="absolute inset-2 rounded-full border border-indigo-400/40"
            initial={{ scale: 0.85, opacity: 0.7 }}
            animate={{ scale: 1.28, opacity: 0 }}
            transition={{ duration: 1.8, delay: 0.9, repeat: Infinity, ease: 'easeOut' }}
          />
        </>
      )}

      {/* 背后柔和光晕 */}
      <motion.div
        animate={{
          scale: isBusy ? [1, 1.12, 1] : [1, 1.04, 1],
          opacity: isBusy ? [0.45, 0.75, 0.45] : [0.25, 0.4, 0.25],
        }}
        transition={{ duration: isBusy ? 1.6 : 4, repeat: Infinity, ease: 'easeInOut' }}
        className={`absolute inset-6 rounded-full blur-2xl ${
          isDone
            ? 'bg-emerald-500/40'
            : isBusy
              ? 'bg-cyan-500/45'
              : 'bg-indigo-500/35'
        }`}
      />

      {/* 多层星环 SVG */}
      <svg viewBox="0 0 220 220" className="w-full h-full relative z-10">
        <defs>
          <linearGradient id="sonarGradIdle" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#8b5cf6" />
          </linearGradient>
          <linearGradient id="sonarGradActive" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="50%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
          <linearGradient id="sonarGradDone" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>
        </defs>

        {/* 外层虚线刻度环 */}
        <motion.circle
          cx="110"
          cy="110"
          r="98"
          fill="none"
          stroke={ringStroke}
          strokeOpacity="0.32"
          strokeWidth="1.5"
          strokeDasharray="4 8"
          animate={{ rotate: 360 }}
          transition={{ duration: isBusy ? 8 : 36, repeat: Infinity, ease: 'linear' }}
          style={{ transformOrigin: '110px 110px' }}
        />

        {/* 中层反向弧线 */}
        <motion.circle
          cx="110"
          cy="110"
          r="86"
          fill="none"
          stroke={ringStroke}
          strokeOpacity="0.65"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray="110 430"
          animate={{ rotate: -360 }}
          transition={{ duration: isBusy ? 2.1 : 14, repeat: Infinity, ease: 'linear' }}
          style={{ transformOrigin: '110px 110px' }}
        />

        {/* 内层进度实心环 */}
        <circle
          cx="110"
          cy="110"
          r="74"
          fill="none"
          className="stroke-slate-200/80 dark:stroke-white/10"
          strokeWidth="6"
        />
        <motion.circle
          cx="110"
          cy="110"
          r="74"
          fill="none"
          stroke={ringStroke}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={465}
          initial={{ strokeDashoffset: 465 }}
          animate={{
            strokeDashoffset: isBusy
              ? 465 - (465 * Math.max(12, progressPct)) / 100
              : mode === 'idle'
                ? 360
                : 0,
          }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          transform="rotate(-90 110 110)"
        />
      </svg>

      {/* 中心玻璃圆盘数据展示 */}
      <div className="absolute inset-11 rounded-full bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/80 dark:border-white/10 shadow-inner flex flex-col items-center justify-center text-center px-3 z-20">
        {isDone ? (
          <CheckCircle2 className="w-6 h-6 text-emerald-500 mb-1" />
        ) : (
          <Sparkles
            className={`w-5 h-5 mb-1 ${
              isBusy ? 'text-cyan-400 animate-pulse' : 'text-blue-500 dark:text-blue-400'
            }`}
          />
        )}
        <CountUp
          value={bytes}
          formatter={formatBytes}
          className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white tabular-nums leading-none"
        />
        <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-1">
          {subtitle}
        </span>
      </div>
    </div>
  )
}
