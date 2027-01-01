import { AnimatePresence, motion } from 'motion/react'
import { Square } from 'lucide-react'
import { useI18n } from '../i18n'
import { formatBytes } from '../utils/format'
import { CountUp } from './MotionPrimitives'

interface ScanOverlayProps {
  open: boolean
  foundBytes: number
  stepTitle: string
  progressPct: number
  title?: string
  valueHint?: string
  formatValue?: (n: number) => string
  /** 流式扫描总数动态增长时，展示持续扫描脉冲条而非固定百分比 */
  indeterminate?: boolean
  /** 当前正在处理的文件或目录路径 */
  currentPath?: string
  /** 传入后在遮罩卡片底部渲染可随时点击的中断按钮 */
  onCancel?: () => void
  cancelLabel?: string
  cancelling?: boolean
}

const RING = 2 * Math.PI * 58

/**
 * 扫描进度弹出层：轨道进度 + 旋转扫掠 + 向外发散雷达波（边缘柔化消隐）
 */
export function ScanOverlay({
  open,
  foundBytes,
  stepTitle,
  progressPct,
  title,
  valueHint,
  formatValue = formatBytes,
  indeterminate = false,
  currentPath,
  onCancel,
  cancelLabel,
  cancelling = false,
}: ScanOverlayProps) {
  const { t } = useI18n()
  const overlayTitle = title ?? t('scanOverlay.title')
  const overlayValueHint = valueHint ?? t('scanOverlay.valueHint')
  const pct = Math.max(6, Math.min(100, progressPct || 6))
  const progressOffset = RING - (RING * pct) / 100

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
            aria-label={overlayTitle}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 4 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-[340px] overflow-hidden rounded-[24px] bg-white shadow-[0_24px_64px_-20px_rgba(15,23,42,0.35)] px-8 pt-8 pb-7"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-sky-100/70 via-blue-50/35 to-transparent" />

            {/* 雷达舞台：径向 mask 让发散波在边缘自然消隐，不出现硬裁切 */}
            <div
              className="relative mx-auto mb-5 flex h-[200px] w-[200px] items-center justify-center"
              style={{
                WebkitMaskImage:
                  'radial-gradient(circle at center, #000 0%, #000 62%, transparent 86%)',
                maskImage:
                  'radial-gradient(circle at center, #000 0%, #000 62%, transparent 86%)',
              }}
            >
              {/* 底层柔光呼吸 */}
              <motion.div
                className="absolute inset-[22%] rounded-full bg-sky-400/25 blur-2xl"
                animate={{ opacity: [0.3, 0.55, 0.3], scale: [0.94, 1.04, 0.94] }}
                transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              />

              {/* 雷达锥扫：conic 旋转，边缘被 mask 吃掉 */}
              <motion.div
                className="absolute inset-[8%] rounded-full opacity-50"
                style={{
                  background:
                    'conic-gradient(from 0deg, transparent 0deg, transparent 280deg, rgba(56,189,248,0.08) 300deg, rgba(37,99,235,0.28) 340deg, rgba(125,211,252,0.45) 360deg)',
                }}
                animate={{ rotate: 360 }}
                transition={{ duration: 2.8, repeat: Infinity, ease: 'linear' }}
              />

              <svg viewBox="0 0 200 200" className="relative z-10 h-full w-full overflow-visible">
                <defs>
                  <linearGradient id="scanArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#2563eb" />
                  </linearGradient>
                </defs>

                {/* 向外发散的雷达波（半径动画 + 透明度衰减，终点仍在 mask 内） */}
                {[0, 0.7, 1.4].map((delay) => (
                  <circle
                    key={delay}
                    cx="100"
                    cy="100"
                    r="28"
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="1.5"
                  >
                    <animate
                      attributeName="r"
                      values="28;78"
                      dur="2.1s"
                      begin={`${delay}s`}
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="stroke-opacity"
                      values="0.55;0.35;0"
                      dur="2.1s"
                      begin={`${delay}s`}
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="stroke-width"
                      values="2;1.2;0.6"
                      dur="2.1s"
                      begin={`${delay}s`}
                      repeatCount="indefinite"
                    />
                  </circle>
                ))}

                {/* 静态引导环 */}
                <circle cx="100" cy="100" r="42" fill="none" stroke="#bae6fd" strokeOpacity="0.35" strokeWidth="1" />
                <circle cx="100" cy="100" r="58" fill="none" stroke="#e8eef5" strokeWidth="5" />

                {/* 进度环 */}
                <circle
                  cx="100"
                  cy="100"
                  r="58"
                  fill="none"
                  stroke="url(#scanArcGrad)"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={RING}
                  strokeDashoffset={progressOffset}
                  transform="rotate(-90 100 100)"
                  style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
                />

                {/* 环上旋转高亮弧 */}
                <g>
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    from="0 100 100"
                    to="360 100 100"
                    dur="2.4s"
                    repeatCount="indefinite"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r="58"
                    fill="none"
                    stroke="#7dd3fc"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray="40 324"
                    strokeOpacity="0.95"
                    transform="rotate(-90 100 100)"
                  />
                </g>
              </svg>

              {/* 中心读数 */}
              <div className="absolute inset-[30%] z-20 flex flex-col items-center justify-center rounded-full bg-white text-center shadow-[0_4px_20px_-6px_rgba(37,99,235,0.22)]">
                <CountUp
                  value={foundBytes}
                  formatter={formatValue}
                  className="text-[17px] font-extrabold tracking-tight text-slate-900 tabular-nums leading-none"
                />
                <span className="mt-1 text-[10px] font-medium text-slate-400">{overlayValueHint}</span>
              </div>
            </div>

            <div className="relative text-center space-y-3">
              <div>
                <h2 className="text-[16px] font-extrabold tracking-tight text-slate-900">
                  {overlayTitle}
                </h2>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed min-h-[2.25rem] px-1 line-clamp-2">
                  {stepTitle || t('scanOverlay.defaultStep')}
                </p>
              </div>

              <div className="space-y-1.5">
                {currentPath && (
                  <p
                    className="text-[11px] text-slate-400 truncate px-1"
                    title={currentPath}
                  >
                    {currentPath}
                  </p>
                )}
                <div className="relative h-1 overflow-hidden rounded-full bg-slate-100">
                  {indeterminate ? (
                    <motion.div
                      className="h-full w-2/5 rounded-full bg-gradient-to-r from-sky-400 via-blue-500 to-sky-400"
                      animate={{ x: ['-100%', '280%'] }}
                      transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                    />
                  ) : (
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-600 transition-[width] duration-400 ease-out"
                      style={{ width: `${pct}%` }}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-medium tabular-nums">
                  <span>{t('scanOverlay.autoClose')}</span>
                  <span className="text-blue-600 font-semibold">
                    {indeterminate ? t('scanOverlay.scanningNow') : `${Math.round(pct)}%`}
                  </span>
                </div>
              </div>

              {onCancel && (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={onCancel}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-100 hover:border-rose-300 disabled:opacity-60 cursor-pointer transition-colors"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    {cancelling
                      ? t('scanOverlay.stopping')
                      : cancelLabel || t('scanOverlay.stopScan')}
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** @deprecated 使用 ScanOverlay */
export const RadarScanner = ScanOverlay
