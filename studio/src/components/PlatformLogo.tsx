import { useId, type ReactNode } from 'react'
import { assetFolderLabel, type ReferencePlatform } from '@/lib/platformAssets'
import { cn } from '@/lib/utils'

const NOTE =
  'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z'

const glyph = (d: string, scale: number, fill = '#fff', dx = 0, dy = 0) => (
  <path d={d} fill={fill} transform={`translate(${12 - 12 * scale + dx} ${12 - 12 * scale + dy}) scale(${scale})`} />
)

const LOGOS: Record<ReferencePlatform, { bg: string; art: ReactNode }> = {
  xhs: {
    bg: '#ff2442',
    art: (
      <text x="12" y="14.9" textAnchor="middle" textLength="19" lengthAdjust="spacingAndGlyphs" fontSize="7.4" fontWeight="800" fill="#fff" fontFamily="'PingFang SC','Noto Sans SC',sans-serif">
        小红书
      </text>
    ),
  },
  douyin: {
    bg: '#0b0b10',
    art: (
      <>
        {glyph(NOTE, 0.62, '#25f4ee', -0.8, -0.5)}
        {glyph(NOTE, 0.62, '#fe2c55', 0.8, 0.5)}
        {glyph(NOTE, 0.62)}
      </>
    ),
  },
  wechat: {
    bg: '#07c160',
    art: (
      <g fill="#fff">
        <path d="M9.6 5C6 5 3.2 7.3 3.2 10.2c0 1.6.9 3 2.3 4l-.6 1.9 2.2-1.1c.8.2 1.6.4 2.5.4h.5a4.9 4.9 0 0 1-.2-1.3c0-2.8 2.7-5 6-5h.1C15.500 6.700 12.800 5 9.600 5z" />
        <path d="M20.800 14.200c0-2.400-2.300-4.300-5-4.300s-5 1.900-5 4.300 2.200 4.300 5 4.300c.6 0 1.300-.1 1.800-.3l1.700.9-.5-1.500c1.200-.8 2-2 2-3.400z" />
        <g fill="#07c160">
          <circle cx="7.500" cy="8.700" r=".85" />
          <circle cx="11.700" cy="8.700" r=".85" />
          <circle cx="14.200" cy="13.100" r=".7" />
          <circle cx="17.500" cy="13.100" r=".7" />
        </g>
      </g>
    ),
  },
  bilibili: {
    bg: '#fb7299',
    art: (
      <g fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4.500" y="7.800" width="15" height="10.700" rx="2.600" />
        <path d="M8.300 4.800l2.600 2.700M15.700 4.800l-2.600 2.700M9 11.900v1.900M15 11.900v1.900" />
      </g>
    ),
  },
  instagram: {
    bg: '',
    art: (
      <g fill="none" stroke="#fff" strokeWidth="1.700">
        <rect x="5" y="5" width="14" height="14" rx="4.200" />
        <circle cx="12" cy="12" r="3.300" />
        <circle cx="16.100" cy="7.900" r=".95" fill="#fff" stroke="none" />
      </g>
    ),
  },
  youtube: { bg: '#ff0033', art: <path d="M9.300 7.600v8.800l7.600-4.400z" fill="#fff" /> },
  x: {
    bg: '#000',
    art: glyph(
      'M18.901 1.153h3.680l-8.040 9.190L24 22.846h-7.406l-5.800-7.584-6.638 7.584H.474l8.600-9.830L0 1.154h7.594l5.243 6.932ZM17.610 20.644h2.039L6.486 3.240H4.298Z',
      0.54,
    ),
  },
  pinterest: {
    bg: '#e60023',
    art: (
      <path
        d="M9.9 19l2.500-9.400M8.500 12.900c-1.500-3.100.5-6.700 4.100-6.700 2.800 0 4.500 1.900 4.500 4.200 0 2.800-1.600 4.900-3.700 4.900-1.200 0-2-.7-2.200-1.500"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    ),
  },
}

/** 平台图标，直接画在页面里，不从外网加载。旁边没有平台名时传 label，读屏和悬停能看到名字。 */
export function PlatformLogo({ platform, label = false, className }: { platform: ReferencePlatform; label?: boolean; className?: string }) {
  const id = useId()
  const logo = LOGOS[platform]
  const name = assetFolderLabel(platform)
  return (
    <svg viewBox="0 0 24 24" className={cn('h-4 w-4 shrink-0', className)} {...(label ? { role: 'img', 'aria-label': name } : { 'aria-hidden': true })}>
      {label && <title>{name}</title>}
      {platform === 'instagram' && (
        <radialGradient id={id} cx=".28" cy="1.050" r="1.150">
          <stop offset="0" stopColor="#fdc468" />
          <stop offset=".35" stopColor="#f56040" />
          <stop offset=".65" stopColor="#d62976" />
          <stop offset="1" stopColor="#6a4ad8" />
        </radialGradient>
      )}
      <rect width="24" height="24" rx="6" fill={platform === 'instagram' ? `url(#${id})` : logo.bg} />
      {(platform === 'x' || platform === 'douyin') && <rect x=".5" y=".5" width="23" height="23" rx="5.500" fill="none" stroke="#fff" strokeOpacity=".22" />}
      {logo.art}
    </svg>
  )
}

export function PlatformLogos({ platforms, className }: { platforms: ReferencePlatform[]; className?: string }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {platforms.map((p) => (
        <PlatformLogo key={p} platform={p} label className={className} />
      ))}
    </span>
  )
}
