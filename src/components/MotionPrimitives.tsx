import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'

interface CountUpProps {
  value: number
  formatter: (n: number) => string
  durationMs?: number
  className?: string
}

/**
 * 平滑数字滚动递增（React Bits 风格）
 */
export function CountUp({ value, formatter, durationMs = 700, className }: CountUpProps) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)

  useEffect(() => {
    const startVal = prevRef.current
    const endVal = value
    if (startVal === endVal) return
    const startTime = performance.now()
    let rafId = 0

    const tick = (now: number) => {
      const elapsed = now - startTime
      const t = Math.min(1, elapsed / durationMs)
      const eased = 1 - Math.pow(1 - t, 3)
      setDisplay(startVal + (endVal - startVal) * eased)
      if (t < 1) {
        rafId = requestAnimationFrame(tick)
      } else {
        prevRef.current = endVal
        setDisplay(endVal)
      }
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [value, durationMs])

  return <span className={className}>{formatter(display)}</span>
}

interface SpotlightCardProps {
  children: ReactNode
  className?: string
  spotlightColor?: string
  onClick?: () => void
}

/**
 * 鼠标跟随聚光玻璃卡片（React Bits SpotlightCard 风格）
 */
export function SpotlightCard({
  children,
  className = '',
  spotlightColor = 'rgba(56, 189, 248, 0.14)',
  onClick,
}: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  })

  return (
    <div
      ref={ref}
      onClick={onClick}
      onMouseMove={(e) => {
        const rect = ref.current?.getBoundingClientRect()
        if (!rect) return
        setPos({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          active: true,
        })
      }}
      onMouseLeave={() => setPos((p) => ({ ...p, active: false }))}
      className={`relative overflow-hidden ${className}`}
    >
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: pos.active ? 1 : 0,
          background: `radial-gradient(300px circle at ${pos.x}px ${pos.y}px, ${spotlightColor}, transparent 70%)`,
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  )
}

interface ShimmerButtonProps {
  children: ReactNode
  disabled?: boolean
  onClick?: () => void
  className?: string
  variant?: 'primary' | 'emerald'
}

/**
 * 商业软件主操作流光按钮（带按压弹性与流光扫过）
 */
export function ShimmerButton({
  children,
  disabled,
  onClick,
  className = '',
  variant = 'primary',
}: ShimmerButtonProps) {
  const gradient =
    variant === 'emerald'
      ? 'from-emerald-500 via-teal-500 to-cyan-500 shadow-emerald-500/30'
      : 'from-blue-600 via-indigo-600 to-violet-600 shadow-indigo-500/30'

  return (
    <motion.button
      type="button"
      disabled={disabled}
      onClick={onClick}
      whileHover={disabled ? undefined : { scale: 1.02 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      className={`relative overflow-hidden inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r ${gradient} px-5 py-2.5 text-sm font-semibold text-white shadow-lg transition-opacity disabled:opacity-40 disabled:shadow-none cursor-pointer disabled:cursor-not-allowed ${className}`}
    >
      {!disabled && (
        <span className="pointer-events-none absolute inset-0 overflow-hidden">
          <span className="animate-shimmer absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        </span>
      )}
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </motion.button>
  )
}

interface ScanBeamProps {
  active: boolean
  progress?: number
  className?: string
}

/**
 * 霓虹流光扫描进度条
 */
export function ScanBeam({ active, progress, className = '' }: ScanBeamProps) {
  return (
    <div
      className={`relative h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10 ${className}`}
    >
      {typeof progress === 'number' && (
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-violet-500 shadow-[0_0_12px_rgba(56,189,248,0.65)]"
          initial={{ width: 0 }}
          animate={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
        />
      )}
      {active && (
        <motion.div
          className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/75 to-transparent"
          initial={{ x: '-100%' }}
          animate={{ x: '400%' }}
          transition={{ duration: 1.25, repeat: Infinity, ease: 'linear' }}
        />
      )}
    </div>
  )
}

/**
 * 极光氛围背景层（低饱和度呼吸光球，营造深邃桌面工具空间感）
 */
export function AuroraBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
      <motion.div
        animate={{ x: [0, 28, -12, 0], y: [0, -18, 16, 0], scale: [1, 1.08, 0.96, 1] }}
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-32 left-48 h-96 w-96 rounded-full bg-blue-500/15 dark:bg-blue-600/20 blur-[110px]"
      />
      <motion.div
        animate={{ x: [0, -24, 18, 0], y: [0, 20, -16, 0], scale: [1, 0.94, 1.07, 1] }}
        transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute top-16 right-16 h-80 w-80 rounded-full bg-violet-500/15 dark:bg-violet-600/20 blur-[110px]"
      />
      <motion.div
        animate={{ x: [0, 18, -22, 0], y: [0, -14, 12, 0] }}
        transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-cyan-400/10 dark:bg-cyan-500/15 blur-[110px]"
      />
    </div>
  )
}
