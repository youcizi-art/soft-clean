import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import {
  I18nProvider,
  LOCALE_STORAGE_KEY,
  LOCALES,
  messagesByLocale,
  type Locale,
} from './i18n'

interface ErrorBoundaryState {
  error: Error | null
}

function resolveErrorTitle(): string {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY)
    const locale = LOCALES.some((item) => item.code === stored)
      ? (stored as Locale)
      : 'zh'
    return messagesByLocale[locale].errorBoundary.title
  } catch {
    return messagesByLocale.zh.errorBoundary.title
  }
}

/**
 * 顶层错误边界：防止未捕获的前端异常导致整个桌面窗口白屏
 */
class RootErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CizhenyuClean UI crashed:', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-screen w-screen bg-slate-950 text-slate-100 p-8 flex flex-col justify-center items-center">
          <div className="max-w-xl w-full rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 space-y-3">
            <h1 className="text-lg font-bold text-rose-300">{resolveErrorTitle()}</h1>
            <p className="text-xs text-slate-300 break-all">{this.state.error.message}</p>
            <pre className="text-[11px] text-slate-400 bg-black/40 p-3 rounded-lg overflow-auto max-h-60">
              {this.state.error.stack}
            </pre>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <I18nProvider>
        <App />
      </I18nProvider>
    </RootErrorBoundary>
  </StrictMode>,
)
