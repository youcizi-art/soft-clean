import { motion } from 'motion/react'

interface HeroIllustrationProps {
  scanning?: boolean
}

/**
 * 首页右侧 3D 质感悬浮主视觉插画（笔记本 + 发光文件夹 + 立体扫把 + 青蓝旋转光环 + 漂浮微件）
 */
export function HeroIllustration({ scanning = false }: HeroIllustrationProps) {
  return (
    <div className="relative w-[360px] h-[230px] shrink-0 select-none pointer-events-none">
      {/* 柔和底光 */}
      <motion.div
        animate={{ scale: scanning ? [1, 1.12, 1] : [1, 1.04, 1], opacity: [0.55, 0.85, 0.55] }}
        transition={{ duration: scanning ? 1.4 : 4.2, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute inset-x-10 bottom-4 h-24 rounded-full bg-gradient-to-r from-sky-300/60 via-blue-400/50 to-cyan-300/60 blur-2xl"
      />

      <svg viewBox="0 0 380 250" className="w-full h-full relative z-10" fill="none">
        <defs>
          <linearGradient id="padBase" x1="40" y1="180" x2="340" y2="230" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#dbeafe" />
            <stop offset="50%" stopColor="#bfdbfe" />
            <stop offset="100%" stopColor="#e0f2fe" />
          </linearGradient>
          <linearGradient id="laptopBase" x1="90" y1="160" x2="290" y2="215" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#2563eb" />
          </linearGradient>
          <linearGradient id="folderGlass" x1="120" y1="35" x2="275" y2="175" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60a5fa" />
            <stop offset="55%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#1d4ed8" />
          </linearGradient>
          <linearGradient id="orbitRing" x1="55" y1="95" x2="325" y2="165" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#e0f2fe" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="broomBristle" x1="205" y1="95" x2="270" y2="160" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#dbeafe" />
          </linearGradient>
          <linearGradient id="broomStick" x1="255" y1="32" x2="305" y2="96" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="100%" stopColor="#60a5fa" />
          </linearGradient>
        </defs>

        {/* 悬浮底座平台 */}
        <ellipse cx="195" cy="204" rx="146" ry="30" fill="url(#padBase)" fillOpacity="0.85" />
        <ellipse
          cx="195"
          cy="198"
          rx="126"
          ry="22"
          fill="white"
          fillOpacity="0.65"
          stroke="#93c5fd"
          strokeOpacity="0.55"
        />

        {/* 笔记本机身底座 */}
        <path
          d="M92 178L136 154H256L294 182C298 185 296 192 290 194L154 204C146 205 138 203 132 199L90 184C87 182 88 179 92 178Z"
          fill="url(#laptopBase)"
        />
        <path
          d="M114 176L146 160H242L268 179L154 189L114 176Z"
          fill="#1e3a8a"
          fillOpacity="0.35"
        />

        {/* 发光立体文件夹屏幕 */}
        <motion.g
          animate={{ y: [0, -5, 0] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M132 54C132 46 138 40 146 40H186L200 54H258C266 54 272 60 272 68V154C272 162 266 168 258 168H146C138 168 132 162 132 154V54Z"
            fill="#93c5fd"
            fillOpacity="0.55"
          />
          <rect
            x="126"
            y="54"
            width="142"
            height="112"
            rx="16"
            fill="url(#folderGlass)"
            stroke="white"
            strokeOpacity="0.65"
            strokeWidth="2"
          />
          {/* 文件夹玻璃高光 */}
          <path
            d="M136 68H256"
            stroke="white"
            strokeOpacity="0.45"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </motion.g>

        {/* 环绕青蓝能量光环 */}
        <motion.ellipse
          cx="198"
          cy="134"
          rx="126"
          ry="34"
          transform="rotate(-11 198 134)"
          stroke="url(#orbitRing)"
          strokeWidth={scanning ? '5' : '3.5'}
          strokeDasharray={scanning ? '90 25 40 20' : '240 18 60 14'}
          animate={{ strokeDashoffset: [0, -340] }}
          transition={{ duration: scanning ? 1.4 : 6, repeat: Infinity, ease: 'linear' }}
        />

        {/* 倾斜 3D 白色清理扫把 */}
        <motion.g
          animate={
            scanning
              ? { rotate: [-6, 8, -6], x: [0, -8, 0] }
              : { y: [0, -6, 0], rotate: [0, 2, 0] }
          }
          transition={{ duration: scanning ? 0.9 : 3.8, repeat: Infinity, ease: 'easeInOut' }}
          style={{ transformOrigin: '240px 115px' }}
        >
          <rect
            x="275"
            y="34"
            width="12"
            height="64"
            rx="6"
            transform="rotate(38 275 34)"
            fill="url(#broomStick)"
            stroke="white"
            strokeOpacity="0.7"
          />
          <rect
            x="231"
            y="78"
            width="42"
            height="12"
            rx="6"
            transform="rotate(38 231 78)"
            fill="#60a5fa"
          />
          <path
            d="M225 87L262 116L238 152C235 156 229 157 225 154L194 130C190 127 189 121 192 117L225 87Z"
            fill="url(#broomBristle)"
            stroke="#bfdbfe"
            strokeWidth="1.5"
          />
          <path
            d="M210 138L226 118M220 145L236 125M230 151L245 132"
            stroke="#93c5fd"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </motion.g>

        {/* 左侧漂浮 Windows 玻璃微件 */}
        <motion.g
          animate={{ y: [0, -7, 0] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect
            x="56"
            y="58"
            width="36"
            height="36"
            rx="10"
            transform="rotate(-12 56 58)"
            fill="#60a5fa"
            fillOpacity="0.88"
            stroke="white"
            strokeOpacity="0.8"
          />
          <g transform="rotate(-12 74 76)">
            <rect x="65" y="67" width="7" height="7" rx="1.5" fill="white" />
            <rect x="74" y="67" width="7" height="7" rx="1.5" fill="white" fillOpacity="0.85" />
            <rect x="65" y="76" width="7" height="7" rx="1.5" fill="white" fillOpacity="0.85" />
            <rect x="74" y="76" width="7" height="7" rx="1.5" fill="white" />
          </g>
        </motion.g>

        {/* 左下漂浮小玻璃块 */}
        <motion.rect
          x="36"
          y="112"
          width="24"
          height="24"
          rx="7"
          transform="rotate(-8 36 112)"
          fill="#93c5fd"
          fillOpacity="0.7"
          stroke="white"
          strokeOpacity="0.8"
          animate={{ y: [0, 6, 0] }}
          transition={{ duration: 4.1, repeat: Infinity, ease: 'easeInOut' }}
        />

        {/* 右侧漂浮透明小窗口 */}
        <motion.g
          animate={{ y: [0, -6, 0] }}
          transition={{ duration: 3.8, delay: 0.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect
            x="306"
            y="144"
            width="38"
            height="34"
            rx="9"
            fill="white"
            fillOpacity="0.75"
            stroke="#93c5fd"
            strokeOpacity="0.8"
          />
          <rect x="313" y="151" width="11" height="9" rx="2" fill="#bfdbfe" />
          <rect x="326" y="151" width="11" height="9" rx="2" fill="#93c5fd" />
          <rect x="313" y="162" width="11" height="9" rx="2" fill="#93c5fd" />
          <rect x="326" y="162" width="11" height="9" rx="2" fill="#60a5fa" />
        </motion.g>
      </svg>
    </div>
  )
}
