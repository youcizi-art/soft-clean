import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  Folder,
  FolderOpen,
  HardDrive,
  Link2,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react'
import type { DriveSummary, MigrationRiskLevel, SpaceNode, SpaceScanResult } from '../types'
import { formatBytes } from '../utils/format'
import { identifyBigFile, type FileAdviceLevel } from '../utils/fileKnowledge'
import { ShimmerButton } from '../components/MotionPrimitives'
import { SpaceDonutChart } from '../components/SpaceDonutChart'
import { Drive3DIcon } from '../components/ModuleIcons'
import { ScanOverlay } from '../components/RadarScanner'

export interface CachedSpaceScan {
  result: SpaceScanResult
  scannedAt: string
}

interface SpaceMapPageProps {
  drives: DriveSummary[]
  initialDrive?: string | null
  scanningDrive: string | null
  resultsByDrive: Record<string, CachedSpaceScan>
  onScan: (root: string) => void
  onPickForMigration: (sourcePath: string) => void
  onRevealFile: (fullPath: string) => void
}

const RISK_STYLE: Record<MigrationRiskLevel, string> = {
  recommended: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
  caution: 'bg-amber-500/15 text-amber-700 border-amber-500/30',
  forbidden: 'bg-rose-500/15 text-rose-700 border-rose-500/30',
}

const ADVICE_STYLE: Record<FileAdviceLevel, { label: string; className: string }> = {
  safe: { label: '可安全删除', className: 'bg-emerald-400/20 text-emerald-300' },
  caution: { label: '需确认用途', className: 'bg-amber-400/20 text-amber-300' },
  danger: { label: '禁止手动删除', className: 'bg-rose-400/20 text-rose-300' },
}

/**
 * 空间地图：首页选盘分析，结果在独立页面展示
 */
export function SpaceMapPage({
  drives,
  initialDrive,
  scanningDrive,
  resultsByDrive,
  onScan,
  onPickForMigration,
  onRevealFile,
}: SpaceMapPageProps) {
  const [view, setView] = useState<'home' | 'result'>('home')
  const [selectedDrive, setSelectedDrive] = useState(
    () => initialDrive || drives[0]?.root || 'C:\\',
  )
  const [resultDrive, setResultDrive] = useState(
    () => initialDrive || drives[0]?.root || 'C:\\',
  )
  const [navStack, setNavStack] = useState<SpaceNode[]>([])
  const [hoveredPath, setHoveredPath] = useState<string | null>(null)
  const [hoveredFile, setHoveredFile] = useState<{ fullPath: string; sizeBytes: number } | null>(
    null,
  )
  const [fileTipPos, setFileTipPos] = useState<{ top: number; left: number } | null>(null)

  useEffect(() => {
    if (!initialDrive) return
    setSelectedDrive(initialDrive)
    setView('home')
  }, [initialDrive])

  useEffect(() => {
    if (scanningDrive) {
      setView('result')
      setResultDrive(scanningDrive)
    }
  }, [scanningDrive])

  const isScanning = scanningDrive === resultDrive
  const cached = resultsByDrive[resultDrive] || null
  const result = cached?.result ?? null
  const currentNode = navStack.length > 0 ? navStack[navStack.length - 1] : result?.root ?? null
  const maxChildSize = Math.max(1, ...(currentNode?.children.map((c) => c.sizeBytes) ?? [1]))
  const driveLetter = selectedDrive.slice(0, 2)
  const resultLetter = resultDrive.slice(0, 2)
  const homeCached = resultsByDrive[selectedDrive]

  const enterResultAndScan = () => {
    setResultDrive(selectedDrive)
    setNavStack([])
    setHoveredPath(null)
    setHoveredFile(null)
    setFileTipPos(null)
    setView('result')
    onScan(selectedDrive)
  }

  const openCachedResult = () => {
    setResultDrive(selectedDrive)
    setNavStack([])
    setHoveredPath(null)
    setHoveredFile(null)
    setFileTipPos(null)
    setView('result')
  }

  const hoveredFileInfo = hoveredFile ? identifyBigFile(hoveredFile.fullPath) : null

  // —— 分析结果页 ——
  if (view === 'result') {
    return (
      <div className="space-y-5">
        <ScanOverlay
          open={isScanning}
          foundBytes={0}
          stepTitle={`正在构建 ${resultLetter} 空间全景图…`}
          progressPct={isScanning ? 42 : 100}
          title="正在分析磁盘"
        />

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setView('home')}
            disabled={isScanning}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer shadow-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回
          </button>

          <div className="text-center min-w-0">
            <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">
              {isScanning ? `正在分析 ${resultLetter}` : `${resultLetter} 分析结果`}
            </h1>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {isScanning
                ? '请稍候，完成后将展示环形占比与大文件清单'
                : cached
                  ? `分析于 ${cached.scannedAt}`
                  : '暂无结果'}
            </p>
          </div>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => {
              setNavStack([])
              onScan(resultDrive)
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            重新分析
          </button>
        </div>

        {!isScanning && result && currentNode && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 space-y-4">
              <div className="rounded-2xl bg-white/90 p-5 shadow-[0_6px_24px_-12px_rgba(37,99,235,0.14)]">
                <SpaceDonutChart
                  node={currentNode}
                  hoveredPath={hoveredPath}
                  onHoverPath={setHoveredPath}
                  onSelectChild={(child) => setNavStack((s) => [...s, child])}
                />
              </div>

              <div className="rounded-2xl bg-white/90 overflow-hidden shadow-[0_6px_24px_-12px_rgba(37,99,235,0.14)]">
                <div className="flex items-center justify-between px-4 py-3 bg-slate-50/80">
                  <div className="flex items-center gap-2 min-w-0">
                    {navStack.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setNavStack((s) => s.slice(0, -1))
                          setHoveredPath(null)
                        }}
                        className="p-1.5 rounded-full hover:bg-slate-200 text-slate-600 cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                    )}
                    <span className="text-xs font-semibold text-slate-700 truncate">
                      {currentNode.fullPath}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-slate-600 tabular-nums shrink-0">
                    合计 {formatBytes(currentNode.sizeBytes)}
                  </span>
                </div>

                <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                  {currentNode.children.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400">
                      当前目录下没有子文件夹
                    </div>
                  ) : (
                    currentNode.children.map((child) => {
                      const pct = (child.sizeBytes / maxChildSize) * 100
                      const isForbidden = child.riskLevel === 'forbidden'
                      const isHighlighted = hoveredPath === child.fullPath
                      return (
                        <div
                          key={child.fullPath}
                          onMouseEnter={() => setHoveredPath(child.fullPath)}
                          onMouseLeave={() => setHoveredPath(null)}
                          className={`group px-4 py-3 transition-colors ${
                            isHighlighted ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer"
                              onClick={() => {
                                if (!child.isReparsePoint && child.children.length > 0) {
                                  setNavStack((s) => [...s, child])
                                  setHoveredPath(null)
                                }
                              }}
                            >
                              {child.isReparsePoint ? (
                                <Link2 className="w-4 h-4 text-violet-400 shrink-0" />
                              ) : (
                                <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                              )}
                              <span className="text-sm font-medium text-slate-800 truncate">
                                {child.name}
                              </span>
                              {child.migrated ? (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-700 shrink-0">
                                  已迁移 · 省 {formatBytes(child.migrated.savedBytes)}
                                </span>
                              ) : (
                                <span
                                  title={child.riskReason}
                                  className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full border shrink-0 ${RISK_STYLE[child.riskLevel]}`}
                                >
                                  {child.riskLevel === 'forbidden' ? (
                                    <ShieldAlert className="w-3 h-3" />
                                  ) : child.riskLevel === 'recommended' ? (
                                    <CheckCircle2 className="w-3 h-3" />
                                  ) : (
                                    <AlertTriangle className="w-3 h-3" />
                                  )}
                                  {child.riskBadge}
                                </span>
                              )}
                            </div>

                            {!child.isReparsePoint &&
                              !isForbidden &&
                              child.sizeBytes > 10 * 1024 * 1024 && (
                                <button
                                  type="button"
                                  onClick={() => onPickForMigration(child.fullPath)}
                                  className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 transition-opacity cursor-pointer"
                                >
                                  <ArrowRightLeft className="w-3 h-3" />
                                  迁移释放
                                </button>
                              )}

                            <span className="text-xs font-bold text-slate-700 tabular-nums shrink-0 w-18 text-right">
                              {formatBytes(child.sizeBytes)}
                            </span>
                          </div>

                          {!child.isReparsePoint && (
                            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${Math.max(1, pct)}%` }}
                                transition={{ duration: 0.35 }}
                                className={`h-full rounded-full ${
                                  child.riskLevel === 'forbidden'
                                    ? 'bg-rose-400/75'
                                    : child.riskLevel === 'recommended'
                                      ? 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                                      : 'bg-amber-400/80'
                                }`}
                              />
                            </div>
                          )}
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white/90 overflow-hidden shadow-[0_6px_24px_-12px_rgba(37,99,235,0.14)]">
              <div className="px-4 py-3 bg-slate-50/80">
                <div className="text-xs font-semibold text-slate-700">
                  Top 大文件（共 {result.bigFiles.length} 个）
                </div>
              </div>
              <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
                {result.bigFiles.map((file) => {
                  const info = identifyBigFile(file.fullPath)
                  return (
                    <div
                      key={file.fullPath}
                      onMouseEnter={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect()
                        const tipWidth = 248
                        const left = Math.max(12, rect.left - tipWidth - 10)
                        const top = Math.min(window.innerHeight - 160, Math.max(12, rect.top))
                        setHoveredFile(file)
                        setFileTipPos({ top, left })
                      }}
                      onMouseLeave={() => {
                        setHoveredFile(null)
                        setFileTipPos(null)
                      }}
                      className="group px-4 py-2.5 hover:bg-blue-50/50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-800 truncate">
                          {file.fullPath.split(/[\\/]/).pop()}
                        </span>
                        <span className="text-xs font-bold text-slate-700 tabular-nums shrink-0">
                          {formatBytes(file.sizeBytes)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className="text-[10px] text-slate-400 truncate">{info.category}</span>
                        <button
                          type="button"
                          onClick={() => onRevealFile(file.fullPath)}
                          className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 text-[10px] text-blue-600 hover:underline shrink-0 cursor-pointer"
                        >
                          <FolderOpen className="w-3 h-3" />
                          定位
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        <AnimatePresence>
          {hoveredFile && hoveredFileInfo && fileTipPos && (
            <motion.div
              initial={{ opacity: 0, y: 4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.98 }}
              transition={{ duration: 0.14 }}
              style={{ top: fileTipPos.top, left: fileTipPos.left }}
              className="fixed z-[90] w-[240px] rounded-2xl bg-slate-900/95 text-white px-3.5 py-3 shadow-2xl pointer-events-none"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold truncate">{hoveredFileInfo.category}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0 ${ADVICE_STYLE[hoveredFileInfo.level].className}`}
                >
                  {ADVICE_STYLE[hoveredFileInfo.level].label}
                </span>
              </div>
              <p className="text-[11px] text-slate-200 leading-relaxed">
                <span className="text-slate-400">作用：</span>
                {hoveredFileInfo.purpose}
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed mt-1.5">
                <span className="text-slate-400">建议：</span>
                {hoveredFileInfo.advice}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }

  // —— 首页：选盘 + 开始分析 ——
  return (
    <div className="space-y-5">
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1">
        <div className="space-y-3">
          <h1 className="text-[34px] font-black tracking-tight text-slate-900 leading-[1.18] italic">
            看清
            <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
              每一块
            </span>
            磁盘
            <br />
            找到
            <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
              真正
            </span>
            占空间的文件
          </h1>
          <p className="text-sm text-slate-600 font-medium">
            选择磁盘后点击开始分析，生成环形占比与大文件清单
          </p>

          <div className="flex items-center gap-3 pt-1 flex-wrap">
            <ShimmerButton
              disabled={Boolean(scanningDrive)}
              onClick={enterResultAndScan}
              className="rounded-full px-8 py-3.5 text-base font-bold from-[#3490ff] via-[#2574fc] to-[#1a5df5] shadow-[0_10px_26px_-6px_rgba(37,116,252,0.55)]"
            >
              <Search className="w-5 h-5" />
              开始分析 {driveLetter}
            </ShimmerButton>
            {homeCached && (
              <button
                type="button"
                disabled={Boolean(scanningDrive)}
                onClick={openCachedResult}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-blue-200 bg-white/90 px-7 py-3 text-sm font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer shadow-[0_10px_24px_-6px_rgba(37,116,252,0.18)]"
              >
                <HardDrive className="w-4 h-4" />
                查看分析结果
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800 px-0.5">
          <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
            <HardDrive className="w-3.5 h-3.5" />
          </span>
          选择磁盘
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {drives.map((drive) => {
            const pct = drive.totalBytes > 0 ? (drive.usedBytes / drive.totalBytes) * 100 : 0
            const isSystem = drive.root.toUpperCase().startsWith('C:')
            const lowSpace = pct >= 85
            const active = drive.root === selectedDrive
            const hasCache = Boolean(resultsByDrive[drive.root])

            return (
              <button
                key={drive.root}
                type="button"
                onClick={() => setSelectedDrive(drive.root)}
                className={`rounded-xl bg-white/95 p-3.5 text-left transition-all cursor-pointer space-y-2.5 ${
                  active
                    ? 'ring-2 ring-blue-400/70 shadow-[0_8px_20px_-8px_rgba(37,99,235,0.35)]'
                    : 'shadow-[0_2px_12px_-6px_rgba(37,99,235,0.12)] hover:shadow-md hover:shadow-blue-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-slate-800 truncate">
                    {drive.label
                      ? `${drive.label} (${drive.root.slice(0, 2)})`
                      : `本地磁盘 (${drive.root.slice(0, 2)})`}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {hasCache && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" title="已有缓存" />
                    )}
                    {isSystem && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-600">
                        系统盘
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <Drive3DIcon isSystem={isSystem} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-slate-900 tabular-nums truncate">
                      {formatBytes(drive.usedBytes)}{' '}
                      <span className="font-normal text-slate-400">
                        / {formatBytes(drive.totalBytes)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          lowSpace
                            ? 'bg-gradient-to-r from-orange-400 to-rose-500'
                            : 'bg-gradient-to-r from-blue-500 to-sky-400'
                        }`}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>已用 {pct.toFixed(1)}%</span>
                  <span className={active ? 'text-blue-600 font-semibold' : 'text-slate-400'}>
                    {active ? '已选中' : drive.fileSystem || 'NTFS'}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
