import { LOCALES, type Locale, useI18n } from '../i18n'

/**
 * Compact language select sized for the 212px sidebar.
 */
export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n()

  return (
    <label className="flex flex-col gap-1 px-0.5">
      <span className="text-[10px] font-semibold text-slate-500 tracking-wide">
        {t('lang.label')}
      </span>
      <select
        aria-label={t('lang.switcherAria')}
        value={locale}
        onChange={(e) => setLocale(e.target.value as Locale)}
        className="w-full max-w-full rounded-xl border border-blue-100/90 bg-white/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 shadow-[0_2px_8px_-4px_rgba(37,99,235,0.12)] outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-400/25 cursor-pointer appearance-none bg-[length:10px] bg-[right_8px_center] bg-no-repeat"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='%2364748b' d='M1 1l4 4 4-4'/%3E%3C/svg%3E\")",
        }}
      >
        {LOCALES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.nativeLabel}
          </option>
        ))}
      </select>
    </label>
  )
}
