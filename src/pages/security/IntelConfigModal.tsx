import { useEffect, useState } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { AnimatePresence, motion } from 'motion/react'
import { CheckCircle2, ExternalLink, KeyRound, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react'
import type { IntelConfigStatus, LlmConfigStatus } from '../../types'
import { useI18n } from '../../i18n'

const VIRUSTOTAL_API_KEY_URL = 'https://www.virustotal.com/gui/my-apikey'
const HYBRID_ANALYSIS_API_KEY_URL = 'https://www.hybrid-analysis.com/my-account?tab=%23api-key-tab'

interface IntelConfigModalProps {
  open: boolean
  config: IntelConfigStatus | null
  saving: boolean
  llmConfig: LlmConfigStatus | null
  savingLlm: boolean
  onClose: () => void
  onSave: (vtKey?: string, haKey?: string) => Promise<void>
  onSaveLlm: (endpoint: string, model: string, apiKey?: string) => Promise<void>
}

/**
 * 云端威胁情报（VirusTotal v3 / Hybrid Analysis v2）与 LLM 二阶段语义复核引擎配置弹窗
 */
export function IntelConfigModal({
  open,
  config,
  saving,
  llmConfig,
  savingLlm,
  onClose,
  onSave,
  onSaveLlm,
}: IntelConfigModalProps) {
  const { t } = useI18n()
  const [activeTab, setActiveTab] = useState<'intel' | 'llm'>('intel')
  const [vtInput, setVtInput] = useState('')
  const [haInput, setHaInput] = useState('')
  const [llmEndpoint, setLlmEndpoint] = useState('')
  const [llmModel, setLlmModel] = useState('')
  const [llmKeyInput, setLlmKeyInput] = useState('')

  useEffect(() => {
    if (open) {
      setLlmEndpoint(llmConfig?.endpoint ?? '')
      setLlmModel(llmConfig?.model ?? '')
      setLlmKeyInput('')
    }
  }, [open, llmConfig])

  const handleSubmitIntel = async (e: React.FormEvent) => {
    e.preventDefault()
    await onSave(
      vtInput.trim() ? vtInput.trim() : undefined,
      haInput.trim() ? haInput.trim() : undefined,
    )
    setVtInput('')
    setHaInput('')
    onClose()
  }

  const handleSubmitLlm = async (e: React.FormEvent) => {
    e.preventDefault()
    await onSaveLlm(
      llmEndpoint.trim(),
      llmModel.trim(),
      llmKeyInput.trim() ? llmKeyInput.trim() : undefined,
    )
    setLlmKeyInput('')
    onClose()
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={t('security.configModal.title')}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4 }}
            className="w-full max-w-md rounded-3xl border border-white/90 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                  {activeTab === 'intel' ? (
                    <KeyRound className="w-5 h-5" />
                  ) : (
                    <Sparkles className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {t('security.configModal.title')}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t('security.configModal.subtitle')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="inline-flex w-full rounded-full bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab('intel')}
                className={`flex-1 py-1.5 rounded-full transition-colors cursor-pointer ${
                  activeTab === 'intel'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {t('security.configModal.tabIntel')}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('llm')}
                className={`flex-1 py-1.5 rounded-full transition-colors cursor-pointer ${
                  activeTab === 'llm'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {t('security.configModal.tabLlm')}
              </button>
            </div>

            {activeTab === 'intel' ? (
              <>
                <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200/70 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{t('security.configModal.intelPrivacy')}</span>
                </div>

                <form onSubmit={(e) => void handleSubmitIntel(e)} className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="vt-key-input" className="font-bold text-slate-800">
                        {t('security.configModal.vtLabel')}
                      </label>
                      {config?.hasVirustotalKey ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          {t('security.configModal.configuredMasked', {
                            masked: config.virustotalKeyMasked || '****',
                          })}
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void onSave('', undefined)}
                            title={t('security.configModal.clearKeyTitle')}
                            className="ml-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {t('security.configModal.vtUnconfigured')}
                        </span>
                      )}
                    </div>
                    <input
                      id="vt-key-input"
                      type="password"
                      value={vtInput}
                      onChange={(e) => setVtInput(e.target.value)}
                      placeholder={
                        config?.hasVirustotalKey
                          ? t('security.configModal.keyOverridePlaceholder')
                          : t('security.configModal.vtPlaceholder')
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-violet-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void openUrl(VIRUSTOTAL_API_KEY_URL)}
                      className="inline-flex items-center gap-1 text-[11px] text-violet-600 hover:text-violet-800 hover:underline cursor-pointer"
                      title={VIRUSTOTAL_API_KEY_URL}
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>{t('security.configModal.getApiKey')}</span>
                      <span className="text-slate-400 font-mono">virustotal.com/gui/my-apikey</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="ha-key-input" className="font-bold text-slate-800">
                        {t('security.configModal.haLabel')}
                      </label>
                      {config?.hasHybridAnalysisKey ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          {t('security.configModal.configuredMasked', {
                            masked: config.hybridAnalysisKeyMasked || '****',
                          })}
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void onSave(undefined, '')}
                            title={t('security.configModal.clearKeyTitle')}
                            className="ml-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {t('security.configModal.haUnconfigured')}
                        </span>
                      )}
                    </div>
                    <input
                      id="ha-key-input"
                      type="password"
                      value={haInput}
                      onChange={(e) => setHaInput(e.target.value)}
                      placeholder={
                        config?.hasHybridAnalysisKey
                          ? t('security.configModal.keyOverridePlaceholder')
                          : t('security.configModal.haPlaceholder')
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-violet-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void openUrl(HYBRID_ANALYSIS_API_KEY_URL)}
                      className="inline-flex items-center gap-1 text-[11px] text-violet-600 hover:text-violet-800 hover:underline cursor-pointer"
                      title={HYBRID_ANALYSIS_API_KEY_URL}
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>{t('security.configModal.getApiKey')}</span>
                      <span className="text-slate-400 font-mono">hybrid-analysis.com/my-account</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={saving || (!vtInput.trim() && !haInput.trim())}
                      className="rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      {saving ? t('security.configModal.saving') : t('security.configModal.saveIntel')}
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <>
                <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200/70 px-3.5 py-2.5 text-xs text-emerald-800 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  <span>{t('security.configModal.llmPrivacy')}</span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] text-slate-500">
                    {t('security.configModal.presetsLabel')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLlmEndpoint('http://localhost:11434/v1')
                      setLlmModel('qwen2.5:7b')
                    }}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                  >
                    {t('security.configModal.presetOllama')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLlmEndpoint('https://api.openai.com/v1')
                      setLlmModel('gpt-4o-mini')
                    }}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                  >
                    {t('security.configModal.presetOpenAiCompat')}
                  </button>
                </div>

                <form onSubmit={(e) => void handleSubmitLlm(e)} className="space-y-3.5">
                  <div className="space-y-1">
                    <label htmlFor="llm-ep-input" className="text-xs font-bold text-slate-800">
                      {t('security.configModal.endpointLabel')}
                    </label>
                    <input
                      id="llm-ep-input"
                      type="text"
                      value={llmEndpoint}
                      onChange={(e) => setLlmEndpoint(e.target.value)}
                      placeholder={t('security.configModal.endpointPlaceholder')}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-violet-400 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="llm-model-input" className="text-xs font-bold text-slate-800">
                      {t('security.configModal.modelLabel')}
                    </label>
                    <input
                      id="llm-model-input"
                      type="text"
                      value={llmModel}
                      onChange={(e) => setLlmModel(e.target.value)}
                      placeholder={t('security.configModal.modelPlaceholder')}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-violet-400 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="llm-key-input" className="font-bold text-slate-800">
                        {t('security.configModal.llmKeyLabel')}
                      </label>
                      {llmConfig?.hasApiKey && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          {t('security.configModal.configuredMasked', {
                            masked: llmConfig.apiKeyMasked || '****',
                          })}
                          <button
                            type="button"
                            disabled={savingLlm}
                            onClick={() => void onSaveLlm(llmEndpoint, llmModel, '')}
                            title={t('security.configModal.clearKeyTitle')}
                            className="ml-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </span>
                      )}
                    </div>
                    <input
                      id="llm-key-input"
                      type="password"
                      value={llmKeyInput}
                      onChange={(e) => setLlmKeyInput(e.target.value)}
                      placeholder={
                        llmConfig?.hasApiKey
                          ? t('security.configModal.keyOverridePlaceholder')
                          : t('security.configModal.llmKeyPlaceholder')
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-violet-400 focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={savingLlm || !llmEndpoint.trim() || !llmModel.trim()}
                      className="rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      {savingLlm
                        ? t('security.configModal.saving')
                        : t('security.configModal.saveLlm')}
                    </button>
                  </div>
                </form>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
