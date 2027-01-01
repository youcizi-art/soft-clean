import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Sparkles } from 'lucide-react'
import { useI18n } from '../i18n'
import { formatBytes } from '../utils/format'
import { CountUp } from './MotionPrimitives'

interface CleanupOverlayProps {
  /** 是否正在执行清理 */
  open: boolean
  /** 本次计划清理的总字节数 */
  targetBytes: number
  /** 本次计划清理的条目数 */
  itemCount: number
  /** 清理范围标签（如 C: 盘 / 系统垃圾） */
  scopeLabel?: string
}

const CLEANUP_STAGE_KEYS = [
  'cleanupOverlay.stage1',
  'cleanupOverlay.stage2',
  'cleanupOverlay.stage3',
] as const

/** 向心吸入的碎片粒子极坐标配置（角度、延迟、尺寸、色系） */
const PARTICLE_SEEDS = [
  { angle: 18, delay: 0, size: 7, color: '#34d399' },
  { angle: 62, delay: 0.28, size: 5, color: '#38bdf8' },
  { angle: 108, delay: 0.56, size: 8, color: '#10b981' },
  { angle: 152, delay: 0.16, size: 6, color: '#2dd4bf' },
  { angle: 196, delay: 0.74, size: 7, color: '#0ea5e9' },
  { angle: 242, delay: 0.42, size: 5, color: '#34d399' },
  { angle: 288, delay: 0.88, size: 8, color: '#14b8a6' },
  { angle: 334, delay: 0.62, size: 6, color: '#38bdf8' },
]

/**
 * 系统垃圾清理净化动画浮层：
 * 向心吸入碎片粒子 + 双层反向能量净化环 + 脉冲释放读数 + 阶段提示轮播
 */
export function CleanupOverlay({
  open,
  targetBytes,
  itemCount,
  scopeLabel,
}: CleanupOverlayProps) {
  const { t } = useI18n()
  const [stageIdx, setStageIdx] = useState(0)

  // NOTE: 清理期间轮播阶段文案，给予持续活跃反馈，避免用户误以为界面卡住
  useEffect(() => {
    if (!open) {
      setStageIdx(0)
      return
    }
    const timer = window.setInterval(() => {
      setStageIdx((prev) => (prev + 1) % CLEANUP_STAGE_KEYS.length)
    }, 1800)
    return () => window.clearInterval(timer)
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-center justify-center px-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-md" />

          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t('cleanupOverlay.ariaLabel')}
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-[356px] overflow-hidden rounded-[24px] bg-white shadow-[0_24px_64px_-20px_rgba(16,185,129,0.35)] px-8 pt-8 pb-7"
          >
            {/* 顶部翡翠青柔光背景 */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-emerald-100/75 via-teal-50/40 to-transparent" />

            {/* 净化漩涡动画舞台 */}
            <div className="relative mx-auto mb-5 flex h-[200px] w-[200px] items-center justify-center">
              {/* 底层呼吸光晕 */}
              <motion.div
                className="absolute inset-[18%] rounded-full bg-emerald-400/25 blur-2xl"
                animate={{ opacity: [0.35, 0.7, 0.35], scale: [0.92, 1.08, 0.92] }}
                transition={{ duration: 2.0, repeat: Infinity, ease: 'easeInOut' }}
              />

              {/* 向心吸入的垃圾碎片粒子 */}
              {PARTICLE_SEEDS.map((p) => {
                const rad = (p.angle * Math.PI) / 180
                const startX = Math.cos(rad) * 86
                const startY = Math.sin(rad) * 86
                return (
                  <motion.span
                    key={p.angle}
                    className="pointer-events-none absolute rounded-full"
                    style={{
                      width: p.size,
                      height: p.size,
                      backgroundColor: p.color,
                      boxShadow: `0 0 8px ${p.color}`,
                    }}
                    initial={{ x: startX, y: startY, scale: 1, opacity: 0 }}
                    animate={{
                      x: [startX, startX * 0.45, 0],
                      y: [startY, startY * 0.45, 0],
                      scale: [1, 0.75, 0.15],
                      opacity: [0, 0.95, 0],
                    }}
                    transition={{
                      duration: 1.5,
                      delay: p.delay,
                      repeat: Infinity,
                      ease: [0.4, 0, 0.2, 1],
                    }}
                  />
                )
              })}

              {/* 双层反向旋转净化光环 SVG */}
              <svg viewBox="0 0 200 200" className="relative z-10 h-full w-full overflow-visible">
                <defs>
                  <linearGradient id="cleanOuterGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#10b981" />
                    <stop offset="55%" stopColor="#14b8a6" />
                    <stop offset="100%" stopColor="#38bdf8" />
                  </linearGradient>
                  <linearGradient id="cleanInnerGrad" x1="100%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#34d399" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.2" />
                  </linearGradient>
                </defs>

                {/* 静态底座轨道 */}
                <circle cx="100" cy="100" r="64" fill="none" stroke="#e2f6ef" strokeWidth="5" />
                <circle
                  cx="100"
                  cy="100"
                  r="52"
                  fill="none"
                  stroke="#a7f3d0"
                  strokeOpacity="0.55"
                  strokeWidth="1.5"
                  strokeDasharray="6 8"
                />

                {/* 外圈顺时针高速净化弧 */}
                <g>
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    from="0 100 100"
                    to="360 100 100"
                    dur="1.6s"
                    repeatCount="indefinite"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r="64"
                    fill="none"
                    stroke="url(#cleanOuterGrad)"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                    strokeDasharray="110 295"
                  />
                </g>

                {/* 内圈逆时针能量环 */}
                <g>
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    from="360 100 100"
                    to="0 100 100"
                    dur="2.4s"
                    repeatCount="indefinite"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r="52"
                    fill="none"
                    stroke="url(#cleanInnerGrad)"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray="68 260"
                  />
                </g>
              </svg>

              {/* 中心净化圆盘 */}
              <div className="absolute inset-[27%] z-20 flex flex-col items-center justify-center rounded-full bg-white text-center shadow-[0_8px_28px_-8px_rgba(16,185,129,0.32)]">
                <motion.div
                  animate={{ rotate: [0, 12, -10, 0], scale: [1, 1.12, 1] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                  className="mb-1 text-emerald-500"
                >
                  <Sparkles className="w-5 h-5" />
                </motion.div>
                <CountUp
                  value={targetBytes}
                  formatter={formatBytes}
                  className="text-[16px] font-extrabold tracking-tight text-slate-900 tabular-nums leading-none"
                />
                <span className="mt-1 text-[10px] font-semibold text-emerald-600">
                  {itemCount > 0
                    ? t('cleanupOverlay.releasingWithCount', { count: itemCount })
                    : t('cleanupOverlay.releasing')}
                </span>
              </div>
            </div>

            {/* 标题与动态阶段文案 */}
            <div className="relative text-center space-y-3">
              <div>
                <h2 className="text-[16px] font-extrabold tracking-tight text-slate-900">
                  {scopeLabel
                    ? t('cleanupOverlay.titleScope', { scope: scopeLabel })
                    : t('cleanupOverlay.titleDefault')}
                </h2>
                <div className="mt-1.5 min-h-[2.25rem] flex items-center justify-center px-1">
                  <AnimatePresence mode="wait">
                    <motion.p
                      key={stageIdx}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.25 }}
                      className="text-xs text-slate-500 leading-relaxed"
                    >
                      {t(CLEANUP_STAGE_KEYS[stageIdx])}
                    </motion.p>
                  </AnimatePresence>
                </div>
              </div>

              {/* 翡翠流光进度条 */}
              <div className="space-y-1.5">
                <div className="relative h-1.5 overflow-hidden rounded-full bg-emerald-50">
                  <motion.div
                    className="h-full w-2/5 rounded-full bg-gradient-to-r from-emerald-400 via-teal-500 to-sky-400"
                    animate={{ x: ['-100%', '280%'] }}
                    transition={{ duration: 1.35, repeat: Infinity, ease: 'easeInOut' }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium">
                  <span>{t('cleanupOverlay.footerHint')}</span>
                  <span className="text-emerald-600 font-semibold">
                    {t('cleanupOverlay.purifying')}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
