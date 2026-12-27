import { Image as ImageIcon } from 'lucide-react'
import { useWidth, type LinePoint } from '@/components/charts'
import { PlatformLogo, PlatformLogos } from '@/components/PlatformLogo'
import { formatNumber } from '@/lib/analytics'
import type { Bucket } from '@/lib/dashboard'
import { assetFolderLabel } from '@/lib/platformAssets'
import { cn } from '@/lib/utils'
import type { ExtensionPlatform } from '@/lib/xhsExtensionBridge'
import { useState, type SyntheticEvent } from 'react'

const ROW = 'w-full cursor-pointer rounded-lg text-left transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** 平台的封面链接会过期，打不开就留底色，不显示破图 */
export const hideBroken = (e: SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.style.visibility = 'hidden'
}

export const signed = (n: number) => (n === 0 ? '没变' : `${n > 0 ? '+' : '−'}${formatNumber(Math.abs(n))}`)

function Sparkline({ points }: { points: LinePoint[] }) {
  const w = 72
  const h = 24
  const values = points.map((p) => p.value)
  const lo = Math.min(...values)
  const span = Math.max(...values) - lo || 1
  const t0 = Date.parse(points[0].at)
  const time = Date.parse(points[points.length - 1].at) - t0 || 1
  const xy = points.map((p) => [4 + ((Date.parse(p.at) - t0) / time) * (w - 8), h - 4 - ((p.value - lo) / span) * (h - 8)])
  const [ex, ey] = xy[xy.length - 1]
  return (
    <svg width={w} height={h} aria-hidden="true">
      <path d={xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')} fill="none" className="stroke-muted-foreground" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={ex} cy={ey} r={3} className="fill-primary" />
    </svg>
  )
}

/** 图表右上角的小切换 */
export function Switch<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 gap-0.5 rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            value === o.value ? 'bg-card font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export interface PlatformRow {
  id: ExtensionPlatform
  value: number | null
  /** 比上次同步多了多少 */
  change: number | null
  points: LinePoint[]
}

/** 一个平台一行：条形比大小，后面是数字和变化。没有这个数字的平台收在最下面。 */
export function PlatformTable({ rows, onSelect }: { rows: PlatformRow[]; onSelect: (id: ExtensionPlatform) => void }) {
  const known = rows.filter((r) => r.value != null).sort((a, b) => b.value! - a.value!)
  const none = rows.filter((r) => r.value == null)
  const max = Math.max(1, ...known.map((r) => r.value!))
  const moving = known.some((r) => r.points.length > 1)
  return (
    <div className="flex flex-1 flex-col justify-between gap-4">
      <ul className="-mx-2">
        {known.map((r) => {
          return (
            <li key={r.id}>
              <button type="button" onClick={() => onSelect(r.id)} title={`只看${assetFolderLabel(r.id)}`} className={cn(ROW, 'flex items-center gap-3 px-2 py-2.5')}>
                <span className="flex w-24 shrink-0 items-center gap-2 text-sm">
                  <PlatformLogo platform={r.id} className="h-5 w-5" />
                  <span className="truncate">{assetFolderLabel(r.id)}</span>
                </span>
                <span className="h-3 min-w-0 flex-1">
                  <span className="block h-full min-w-[3px] rounded-r bg-(--primary-ink)" style={{ width: `${(r.value! / max) * 100}%` }} />
                </span>
                <span className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums">{formatNumber(r.value)}</span>
                {moving && (
                  <>
                    <span className="w-14 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{r.change == null ? '' : signed(r.change)}</span>
                    <span className="hidden w-[72px] shrink-0 sm:block">{r.points.length > 1 && <Sparkline points={r.points} />}</span>
                  </>
                )}
              </button>
            </li>
          )
        })}
      </ul>
      {none.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <PlatformLogos platforms={none.map((r) => r.id)} className="h-[18px] w-[18px]" />
          还没有这个数字
        </p>
      )}
    </div>
  )
}

export interface TopPost {
  key: string
  title: string
  cover: string
  platforms: ExtensionPlatform[]
  value: number
  onOpen: () => void
}

export function TopPosts({ posts }: { posts: TopPost[] }) {
  const max = Math.max(1, ...posts.map((p) => p.value))
  return (
    <ol className="-mx-2">
      {posts.map((p) => (
        <li key={p.key}>
          <button type="button" onClick={p.onOpen} className={cn(ROW, 'flex items-center gap-3 px-2 py-2')}>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
              {p.cover ? <img src={p.cover} alt="" loading="lazy" referrerPolicy="no-referrer" onError={hideBroken} className="h-full w-full object-cover" /> : <ImageIcon className="h-4 w-4 text-muted-foreground/50" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm">{p.title}</span>
                <PlatformLogos platforms={p.platforms} />
              </span>
              <span className="mt-1.5 flex items-center gap-3">
                <span className="h-1.5 min-w-0 flex-1">
                  <span className="block h-full min-w-[3px] rounded-r bg-(--primary-ink)" style={{ width: `${(p.value / max) * 100}%` }} />
                </span>
                <span className="w-14 shrink-0 text-right text-xs font-semibold tabular-nums">{formatNumber(p.value)}</span>
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}

/** 按时间排的柱子，最高的一根直接写数字，其他的悬停或用方向键看。 */
export function ColumnChart({ buckets, label, height = 220 }: { buckets: Bucket[]; label: string; height?: number }) {
  const [measure, width] = useWidth()
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(1, ...buckets.map((b) => b.value))
  const best = buckets.findIndex((b) => b.value === max)
  const slot = width / buckets.length
  const bar = Math.min(24, slot * 0.6)
  // 天数多的时候日期隔几个写一个，从最后一天往前数
  const every = Math.ceil(40 / slot)
  const y0 = 24
  const y1 = height - 24
  const shown = active === null ? null : buckets[active]
  return (
    <div
      ref={measure}
      style={{ height }}
      tabIndex={0}
      role="group"
      aria-label={`${label}。${buckets.filter((b) => !b.empty).map((b) => `${b.name} ${formatNumber(b.value)}${b.detail ? `，${b.detail}` : ''}`).join('；')}`}
      className="relative rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onPointerMove={(e) => setActive(Math.min(buckets.length - 1, Math.max(0, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / slot))))}
      onPointerLeave={() => setActive(null)}
      onBlur={() => setActive(null)}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
        if (!step) return
        e.preventDefault()
        setActive(Math.min(buckets.length - 1, Math.max(0, (active ?? best) + step)))
      }}
    >
      <svg width={width} height={height} className="absolute inset-0 max-w-full" aria-hidden="true">
        <line x1={0} x2={width} y1={y1 + 0.5} y2={y1 + 0.5} className="stroke-border" />
        {buckets.map((b, i) => {
          const x = slot * i + (slot - bar) / 2
          const h = b.value > 0 ? Math.max(2, (b.value / max) * (y1 - y0)) : 0
          const r = Math.min(4, h)
          return (
            <g key={b.key}>
              {active === i && <rect x={slot * i} y={0} width={slot} height={y1} className="fill-accent/60" />}
              {h > 0 && <path d={`M${x},${y1}V${y1 - h + r}q0,${-r} ${r},${-r}H${x + bar - r}q${r},0 ${r},${r}V${y1}Z`} className="fill-(--primary-ink)" />}
              {i === best && active === null && (
                <text x={x + bar / 2} y={y1 - h - 8} textAnchor="middle" className="fill-foreground text-xs font-semibold">{formatNumber(b.value)}</text>
              )}
              {(buckets.length - 1 - i) % every === 0 && (
                <text x={Math.min(width - 16, Math.max(16, x + bar / 2))} y={height - 6} textAnchor="middle" className="fill-muted-foreground text-[11px]">{b.label}</text>
              )}
            </g>
          )
        })}
      </svg>
      {shown && (
        <div
          className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-lg"
          style={active! >= buckets.length / 2 ? { right: width - slot * active! + 6 } : { left: slot * (active! + 1) + 6 }}
        >
          <div className="font-semibold tabular-nums">{shown.empty ?? formatNumber(shown.value)}</div>
          <div className="text-[11px] text-muted-foreground">{shown.name}{shown.detail && `，${shown.detail}`}</div>
        </div>
      )}
    </div>
  )
}
