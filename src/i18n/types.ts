export type Locale = 'zh' | 'en' | 'ja' | 'de' | 'es'

export interface LocaleMeta {
  code: Locale
  nativeLabel: string
  /** BCP 47 language tag */
  tag: string
}

export const LOCALES: LocaleMeta[] = [
  { code: 'zh', nativeLabel: '中文', tag: 'zh-CN' },
  { code: 'en', nativeLabel: 'English', tag: 'en-US' },
  { code: 'ja', nativeLabel: '日本語', tag: 'ja-JP' },
  { code: 'de', nativeLabel: 'Deutsch', tag: 'de-DE' },
  { code: 'es', nativeLabel: 'Español', tag: 'es-ES' },
]

export const LOCALE_STORAGE_KEY = 'cizhenyuclean.locale'

export const LOCALE_TAG: Record<Locale, string> = {
  zh: 'zh-CN',
  en: 'en-US',
  ja: 'ja-JP',
  de: 'de-DE',
  es: 'es-ES',
}
