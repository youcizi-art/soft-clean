import { motion } from 'motion/react'
import { useI18n } from '../i18n'
import type { SpaceNode } from '../types'
import { formatBytes } from '../utils/format'

const SLICE_COLORS = [
  '#3b82f6',
  '#8b5cf6',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#6366f1',
  '#64748b',
]

interface SpaceDonutChartProps {
  node: SpaceNode
  hoveredPath: string | null
  onHoverPath: (path: string | null) => void
  onSelectChild: (child: SpaceNode) => void
}

/**
 * DaisyDisk 风格交互式环形空间占比图
 */
export function SpaceDonutChart({
  node,
  hoveredPath,
  onHoverPath,
  onSelectChild,
}: SpaceDonutChartProps) {
  const { t } = useI18n()
  const total = Math.max(1, node.sizeBytes)
  const topChildren = node.children.filter((c) => !c.isReparsePoint && c.sizeBytes > 0).slice(0, 7)
  const topSum = topChildren.reduce((acc, c) => acc + c.sizeBytes, 0)
  const otherBytes = Math.max(0, total - topSum)

  const segments = [
    ...topChildren.map((c, idx) => ({
      key: c.fullPath,
      name: c.name,
      bytes: c.sizeBytes,
      color: SLICE_COLORS[idx % SLICE_COLORS.length],
      child: c as SpaceNode | null,
    })),
    ...(otherBytes > 0
      ? [
          {
            key: '__other__',
            name: t('spaceDonut.other'),
            bytes: otherBytes,
            color: SLICE_COLORS[7],
            child: null,
          },
        ]
      : []),
  ]

  const radius = 70
  const circumference = 2 * Math.PI * radius
  let cumulative = 0

  const activeSeg = segments.find((s) => s.key === hoveredPath)

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-44 h-44 shrink-0">
        <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            className="stroke-slate-200/70 dark:stroke-white/10"
            strokeWidth="18"
          />
          {segments.map((seg) => {
            const frac = seg.bytes / total
            const dash = Math.max(2, frac * circumference - 2)
            const offset = -(cumulative * circumference)
            cumulative += frac
            const isActive = hoveredPath === seg.key
            return (
              <motion.circle
                key={seg.key}
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={isActive ? 23 : 18}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                initial={{ opacity: 0 }}
                animate={{ opacity: hoveredPath && !isActive ? 0.35 : 1 }}
                transition={{ duration: 0.2 }}
                onMouseEnter={() => onHoverPath(seg.key)}
                onMouseLeave={() => onHoverPath(null)}
                onClick={() => seg.child && seg.child.children.length > 0 && onSelectChild(seg.child)}
                className={seg.child ? 'cursor-pointer' : ''}
              />
            )
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[100px]">
            {activeSeg ? activeSeg.name : node.name}
          </span>
          <span className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
            {formatBytes(activeSeg ? activeSeg.bytes : node.sizeBytes)}
          </span>
          {activeSeg && (
            <span className="text-[10px] font-semibold text-blue-600 dark:text-cyan-400 tabular-nums">
              {((activeSeg.bytes / total) * 100).toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* 图例 */}
      <div className="flex-1 grid grid-cols-2 gap-x-4 gap-y-2 w-full">
        {segments.map((seg) => {
          const pct = ((seg.bytes / total) * 100).toFixed(1)
          const isActive = hoveredPath === seg.key
          return (
            <div
              key={seg.key}
              onMouseEnter={() => onHoverPath(seg.key)}
              onMouseLeave={() => onHoverPath(null)}
              onClick={() => seg.child && seg.child.children.length > 0 && onSelectChild(seg.child)}
              className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs transition-colors ${
                seg.child ? 'cursor-pointer' : ''
              } ${
                isActive
                  ? 'bg-slate-100 dark:bg-white/10'
                  : 'hover:bg-slate-50 dark:hover:bg-white/5'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate text-slate-700 dark:text-slate-200 font-medium">
                  {seg.name}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {pct}%
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
