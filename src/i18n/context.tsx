import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { messagesByLocale } from './locales'
import type { Messages } from './locales/zh'
import {
  LOCALE_STORAGE_KEY,
  LOCALE_TAG,
  LOCALES,
  type Locale,
} from './types'

type Params = Record<string, string | number>

interface I18nContextValue {
  locale: Locale
  localeTag: string
  setLocale: (locale: Locale) => void
  t: (key: string, params?: Params) => string
  messages: Messages
}

const I18nContext = createContext<I18nContextValue | null>(null)

function isLocale(value: string | null): value is Locale {
  return LOCALES.some((item) => item.code === value)
}

function readStoredLocale(): Locale {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (isLocale(stored)) return stored
  } catch {
    // ignore storage errors
  }
  return 'zh'
}

function getByPath(messages: Messages, key: string): string | undefined {
  const parts = key.split('.')
  let current: unknown = messages
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return typeof current === 'string' ? current : undefined
}

function interpolate(template: string, params?: Params): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name]
    return value === undefined || value === null ? `{${name}}` : String(value)
  })
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => readStoredLocale())

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next)
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next)
    } catch {
      // ignore storage errors
    }
  }, [])

  const messages = messagesByLocale[locale]
  const fallback = messagesByLocale.zh

  const t = useCallback(
    (key: string, params?: Params) => {
      const raw = getByPath(messages, key) ?? getByPath(fallback, key) ?? key
      return interpolate(raw, params)
    },
    [messages, fallback],
  )

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      localeTag: LOCALE_TAG[locale],
      setLocale,
      t,
      messages,
    }),
    [locale, setLocale, t, messages],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider')
  }
  return ctx
}
