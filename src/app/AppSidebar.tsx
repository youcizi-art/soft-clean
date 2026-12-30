import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { ChevronRight } from 'lucide-react'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import {
  BrandShieldLogo,
  Broom3DIcon,
  Folder3DIcon,
  MapPin3DIcon,
  Shield3DIcon,
} from '../components/ModuleIcons'
import { useI18n } from '../i18n'
import type { TabKey } from '../types/navigation'

interface AppSidebarProps {
  tab: TabKey
  onSelectTab: (key: TabKey) => void
  showBrandProduct: boolean
  migrateBadge?: number
  securityBadge?: number
}

export function AppSidebar({
  tab,
  onSelectTab,
  showBrandProduct,
  migrateBadge,
  securityBadge,
}: AppSidebarProps) {
  const { t } = useI18n()

  const navItems: {
    key: TabKey
    label: string
    subtitle: string
    icon: ReactNode
    gradient: string
    arrowBg: string
    badge?: number
  }[] = [
    {
      key: 'cleanup',
      label: t('nav.cleanup'),
      subtitle: t('nav.cleanupSub'),
      icon: <Broom3DIcon className="w-9 h-9" />,
      gradient: 'from-[#e9f2ff] via-[#f1f6ff] to-[#e4efff]',
      arrowBg: 'bg-blue-500/85',
    },
    {
      key: 'spacemap',
      label: t('nav.spaceMap'),
      subtitle: t('nav.spaceMapSub'),
      icon: <MapPin3DIcon className="w-9 h-9" />,
      gradient: 'from-[#e6faf6] via-[#effcf9] to-[#dcf7f0]',
      arrowBg: 'bg-teal-500/85',
    },
    {
      key: 'migrate',
      label: t('nav.migrate'),
      subtitle: t('nav.migrateSub'),
      icon: <Folder3DIcon className="w-9 h-9" />,
      gradient: 'from-[#efeeff] via-[#f4f3ff] to-[#e7e5ff]',
      arrowBg: 'bg-indigo-500/85',
      badge: migrateBadge,
    },
    {
      key: 'security',
      label: t('nav.security'),
      subtitle: t('nav.securitySub'),
      icon: <Shield3DIcon className="w-9 h-9" />,
      gradient: 'from-[#fff3e6] via-[#fff7ef] to-[#ffebd6]',
      arrowBg: 'bg-orange-400/90',
      badge: securityBadge,
    },
  ]

  return (
    <aside className="w-[212px] shrink-0 bg-white/75 backdrop-blur-2xl border-r border-blue-100/90 flex flex-col justify-between pt-4 pb-3 px-3">
      <div>
        <div
          data-tauri-drag-region
          className="flex items-center gap-2.5 px-2.5 pb-4 pt-1 cursor-default"
        >
          <BrandShieldLogo className="w-9 h-9 shrink-0 rounded-xl drop-shadow-sm" />
          <div className="leading-tight">
            <div className="text-[17px] font-extrabold tracking-tight text-slate-800">
              {t('brand.name')}
            </div>
            {showBrandProduct && (
              <div className="text-[10px] font-medium text-blue-500/80 tracking-wide">
                {t('brand.product')}
              </div>
            )}
          </div>
        </div>

        <nav className="space-y-2">
          {navItems.map((item) => {
            const active = tab === item.key
            return (
              <motion.button
                key={item.key}
                type="button"
                onClick={() => onSelectTab(item.key)}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className={`relative w-full overflow-hidden rounded-2xl border bg-gradient-to-br ${item.gradient} p-2.5 text-left cursor-pointer transition-shadow ${
                  active
                    ? 'border-blue-300/90 shadow-[0_10px_22px_-8px_rgba(37,99,235,0.28)] ring-1 ring-blue-400/30'
                    : 'border-white/90 shadow-[0_4px_14px_-8px_rgba(37,99,235,0.12)] hover:shadow-[0_10px_22px_-8px_rgba(37,99,235,0.2)]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="shrink-0 drop-shadow-sm">{item.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-extrabold text-slate-800 leading-tight truncate">
                        {item.label}
                      </span>
                      {item.badge !== undefined && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-blue-600 text-white font-semibold leading-none shrink-0">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 truncate leading-tight">
                      {item.subtitle}
                    </div>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full ${item.arrowBg} text-white flex items-center justify-center shrink-0 shadow-sm ${
                      active ? 'scale-110' : ''
                    }`}
                  >
                    <ChevronRight className="w-3 h-3" />
                  </span>
                </div>
              </motion.button>
            )
          })}
        </nav>
      </div>

      <div>
        <LanguageSwitcher />
      </div>
    </aside>
  )
}
