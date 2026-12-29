import brandLogo from '../assets/brand-logo.png'
import { useI18n } from '../i18n'

/**
 * 定制 3D 质感渐变 SVG 图标集（严格对标设计稿的 5 大功能模块与品牌标识）
 */

export function BrandShieldLogo({ className = 'w-9 h-9' }: { className?: string }) {
  const { t } = useI18n()
  return (
    <img
      src={brandLogo}
      alt={t('brand.logoAlt')}
      draggable={false}
      className={`object-contain select-none ${className}`}
    />
  )
}

export function Broom3DIcon({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <defs>
        <linearGradient id="broomHandle" x1="36" y1="8" x2="54" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93c5fd" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
        <linearGradient id="broomHead" x1="12" y1="26" x2="44" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      <rect
        x="38"
        y="7"
        width="7"
        height="26"
        rx="3.5"
        transform="rotate(34 38 7)"
        fill="url(#broomHandle)"
      />
      <path
        d="M23 28C26 24.5 31 24.5 34.5 27.2L41.5 32.5C44.5 34.8 45 39.2 42.5 42.3L33.5 53.5C31.5 56 27.8 56.4 25.2 54.4L13.5 45.4C10.8 43.3 10.4 39.4 12.6 36.8L23 28Z"
        fill="url(#broomHead)"
      />
      <path
        d="M21 31L39 44"
        stroke="white"
        strokeOpacity="0.65"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M17 44L22 38M23 48L28 42M29 52L34 46"
        stroke="white"
        strokeOpacity="0.5"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function MapPin3DIcon({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <defs>
        <linearGradient id="pinBody" x1="18" y1="8" x2="46" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5eead4" />
          <stop offset="100%" stopColor="#0d9488" />
        </linearGradient>
        <linearGradient id="pinBase" x1="12" y1="42" x2="52" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#99f6e4" />
          <stop offset="100%" stopColor="#2dd4bf" />
        </linearGradient>
      </defs>
      <path
        d="M14 48L24 41L40 45L50 40L54 51L38 56L24 52L10 56L14 48Z"
        fill="url(#pinBase)"
        fillOpacity="0.7"
      />
      <path
        d="M32 8C22.6 8 15 15.6 15 25C15 36.8 32 50 32 50C32 50 49 36.8 49 25C49 15.6 41.4 8 32 8Z"
        fill="url(#pinBody)"
      />
      <circle cx="32" cy="24.5" r="6.5" fill="white" fillOpacity="0.92" />
    </svg>
  )
}

export function Folder3DIcon({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <defs>
        <linearGradient id="folderBack" x1="10" y1="14" x2="52" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#818cf8" />
          <stop offset="100%" stopColor="#4f46e5" />
        </linearGradient>
        <linearGradient id="folderFront" x1="10" y1="24" x2="56" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <path
        d="M10 19C10 15.7 12.7 13 16 13H26.5L31.5 18.5H48C51.3 18.5 54 21.2 54 24.5V46C54 49.3 51.3 52 48 52H16C12.7 52 10 49.3 10 46V19Z"
        fill="url(#folderBack)"
      />
      <rect x="10" y="23" width="44" height="29" rx="6" fill="url(#folderFront)" />
      <path
        d="M17 31H47"
        stroke="white"
        strokeOpacity="0.45"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function Sync3DIcon({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <defs>
        <linearGradient id="syncGrad1" x1="12" y1="14" x2="50" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
        <linearGradient id="syncGrad2" x1="14" y1="30" x2="52" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2dd4bf" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
      </defs>
      <path
        d="M16 28C17.8 19.5 25.4 13.5 34.4 14C41.2 14.4 47 18.3 49.8 24"
        stroke="url(#syncGrad1)"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path d="M51 14L52.5 26L40.5 24.5L51 14Z" fill="#0284c7" />
      <path
        d="M48 36C46.2 44.5 38.6 50.5 29.6 50C22.8 49.6 17 45.7 14.2 40"
        stroke="url(#syncGrad2)"
        strokeWidth="6.5"
        strokeLinecap="round"
      />
      <path d="M13 50L11.5 38L23.5 39.5L13 50Z" fill="#0ea5e9" />
    </svg>
  )
}

export function Shield3DIcon({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none">
      <defs>
        <linearGradient id="shieldOrange" x1="14" y1="8" x2="50" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fdba74" />
          <stop offset="50%" stopColor="#fb923c" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      <path
        d="M32 7L12 15.2V30.5C12 43.8 20.5 54.4 32 58C43.5 54.4 52 43.8 52 30.5V15.2L32 7Z"
        fill="url(#shieldOrange)"
      />
      <path
        d="M32 10.5L15.5 17.3V30.5C15.5 41.8 22.6 50.8 32 54"
        stroke="white"
        strokeOpacity="0.4"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M34.5 19L23.5 34H31.5L29 46L40.5 30.5H32.5L34.5 19Z" fill="white" />
    </svg>
  )
}

export function Drive3DIcon({ isSystem = false }: { isSystem?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" fill="none">
      <defs>
        <linearGradient id="driveTop" x1="4" y1="8" x2="36" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isSystem ? '#60a5fa' : '#e2e8f0'} />
          <stop offset="100%" stopColor={isSystem ? '#2563eb' : '#cbd5e1'} />
        </linearGradient>
        <linearGradient id="driveBody" x1="4" y1="22" x2="36" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#64748b" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
      </defs>
      <rect x="4" y="21" width="32" height="11" rx="3" fill="url(#driveBody)" />
      <path d="M7 11C7 9.3 8.3 8 10 8H30C31.7 8 33 9.3 33 11L36 22H4L7 11Z" fill="url(#driveTop)" />
      <circle cx="30" cy="26.5" r="1.8" fill={isSystem ? '#38bdf8' : '#34d399'} />
      <rect x="9" y="25.5" width="12" height="2" rx="1" fill="#94a3b8" />
    </svg>
  )
}
