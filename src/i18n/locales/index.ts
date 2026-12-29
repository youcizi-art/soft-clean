import type { Locale } from '../types'
import type { Messages } from './zh'
import { zh } from './zh'
import { en } from './en'
import { ja } from './ja'
import { de } from './de'
import { es } from './es'

export const messagesByLocale: Record<Locale, Messages> = {
  zh,
  en,
  ja,
  de,
  es,
}

export { zh, en, ja, de, es }
export type { Messages }
