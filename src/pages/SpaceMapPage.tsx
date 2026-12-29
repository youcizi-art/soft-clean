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
import { localizeRisk, useI18n } from '../i18n'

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

const ADVICE_CLASS: Record<FileAdviceLevel, string> = {
  safe: 'bg-emerald-400/20 text-emerald-300',
  caution: 'bg-amber-400/20 text-amber-300',
  danger: 'bg-rose-400/20 text-rose-300',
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
  const { t } = useI18n()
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

  const adviceStyle: Record<FileAdviceLevel, { label: string; className: string }> = {
    safe: { label: t('spaceMap.adviceSafe'), className: ADVICE_CLASS.safe },
    caution: { label: t('spaceMap.adviceCaution'), className: ADVICE_CLASS.caution },
    danger: { label: t('spaceMap.adviceDanger'), className: ADVICE_CLASS.danger },
  }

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
  const hoveredCategory = hoveredFileInfo
    ? t(`fileKnowledge.${hoveredFileInfo.id}.category`)
    : ''
  const hoveredPurpose = hoveredFileInfo
    ? t(`fileKnowledge.${hoveredFileInfo.id}.purpose`)
    : ''
  const hoveredAdvice = hoveredFileInfo
    ? t(`fileKnowledge.${hoveredFileInfo.id}.advice`)
    : ''

  // —— 分析结果页 ——
  if (view === 'result') {
    return (
      <div className="space-y-5">
        <ScanOverlay
          open={isScanning}
          foundBytes={0}
          stepTitle={t('spaceMap.buildingMap', { letter: resultLetter })}
          progressPct={isScanning ? 42 : 100}
          title={t('spaceMap.analyzingDisk')}
        />

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setView('home')}
            disabled={isScanning}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer shadow-sm"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t('spaceMap.back')}
          </button>

          <div className="text-center min-w-0">
            <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">
              {isScanning
                ? t('spaceMap.analyzing', { letter: resultLetter })
                : t('spaceMap.analyzeResult', { letter: resultLetter })}
            </h1>
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {isScanning
                ? t('spaceMap.analyzingHint')
                : cached
                  ? t('spaceMap.analyzedAt', { time: cached.scannedAt })
                  : t('spaceMap.noResult')}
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
            {t('spaceMap.reanalyze')}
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
                    {t('common.total', { size: formatBytes(currentNode.sizeBytes) })}
                  </span>
                </div>

                <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                  {currentNode.children.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400">
                      {t('spaceMap.noChildren')}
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
                                  {t('spaceMap.migratedSaved', {
                                    size: formatBytes(child.migrated.savedBytes),
                                  })}
                                </span>
                              ) : (
                                (() => {
                                  const risk = localizeRisk(child.riskBadge, child.riskReason, t)
                                  return (
                                    <span
                                      title={risk.reason}
                                      className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full border shrink-0 ${RISK_STYLE[child.riskLevel]}`}
                                    >
                                      {child.riskLevel === 'forbidden' ? (
                                        <ShieldAlert className="w-3 h-3" />
                                      ) : child.riskLevel === 'recommended' ? (
                                        <CheckCircle2 className="w-3 h-3" />
                                      ) : (
                                        <AlertTriangle className="w-3 h-3" />
                                      )}
                                      {risk.badge}
                                    </span>
                                  )
                                })()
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
                                  {t('spaceMap.migrateFree')}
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
                  {t('spaceMap.bigFiles', { count: result.bigFiles.length })}
                </div>
              </div>
              <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
                {result.bigFiles.map((file) => {
                  const info = identifyBigFile(file.fullPath)
                  const category = t(`fileKnowledge.${info.id}.category`)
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
                        <span className="text-[10px] text-slate-400 truncate">{category}</span>
                        <button
                          type="button"
                          onClick={() => onRevealFile(file.fullPath)}
                          className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 text-[10px] text-blue-600 hover:underline shrink-0 cursor-pointer"
                        >
                          <FolderOpen className="w-3 h-3" />
                          {t('common.locate')}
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
                <span className="text-xs font-bold truncate">{hoveredCategory}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0 ${adviceStyle[hoveredFileInfo.level].className}`}
                >
                  {adviceStyle[hoveredFileInfo.level].label}
                </span>
              </div>
              <p className="text-[11px] text-slate-200 leading-relaxed">
                <span className="text-slate-400">{t('spaceMap.purpose')}</span>
                {hoveredPurpose}
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed mt-1.5">
                <span className="text-slate-400">{t('spaceMap.advice')}</span>
                {hoveredAdvice}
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
            {t('spaceMap.hero.prefix')}
            <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
              {t('spaceMap.hero.highlight1')}
            </span>
            {t('spaceMap.hero.mid')}
            <br />
            {t('spaceMap.hero.midLine')}
            <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
              {t('spaceMap.hero.highlight2')}
            </span>
            {t('spaceMap.hero.suffix')}
          </h1>
          <p className="text-sm text-slate-600 font-medium">{t('spaceMap.subtitle')}</p>

          <div className="flex items-center gap-3 pt-1 flex-wrap">
            <ShimmerButton
              disabled={Boolean(scanningDrive)}
              onClick={enterResultAndScan}
              className="rounded-full px-8 py-3.5 text-base font-bold from-[#3490ff] via-[#2574fc] to-[#1a5df5] shadow-[0_10px_26px_-6px_rgba(37,116,252,0.55)]"
            >
              <Search className="w-5 h-5" />
              {t('spaceMap.startAnalyze', { letter: driveLetter })}
            </ShimmerButton>
            {homeCached && (
              <button
                type="button"
                disabled={Boolean(scanningDrive)}
                onClick={openCachedResult}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-blue-200 bg-white/90 px-7 py-3 text-sm font-bold text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer shadow-[0_10px_24px_-6px_rgba(37,116,252,0.18)]"
              >
                <HardDrive className="w-4 h-4" />
                {t('spaceMap.viewCached')}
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
          {t('spaceMap.selectDisk')}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {drives.map((drive) => {
            const pct = drive.totalBytes > 0 ? (drive.usedBytes / drive.totalBytes) * 100 : 0
            const isSystem = drive.root.toUpperCase().startsWith('C:')
            const lowSpace = pct >= 85
            const active = drive.root === selectedDrive
            const hasCache = Boolean(resultsByDrive[drive.root])
            const letter = drive.root.slice(0, 2)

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
                      ? t('common.labeledDisk', { label: drive.label, letter })
                      : t('common.localDisk', { letter })}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {hasCache && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                        title={t('spaceMap.cachedTitle')}
                      />
                    )}
                    {isSystem && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-600">
                        {t('common.systemDisk')}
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
                  <span>{t('common.usedPct', { pct: pct.toFixed(1) })}</span>
                  <span className={active ? 'text-blue-600 font-semibold' : 'text-slate-400'}>
                    {active ? t('common.selected') : drive.fileSystem || t('common.ntfs')}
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
