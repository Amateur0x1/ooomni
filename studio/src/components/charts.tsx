import { useCallback, useState } from 'react'
import { formatNumber, formatTime } from '@/lib/analytics'
import { cn } from '@/lib/utils'

export interface LinePoint {
  at: string
  value: number
}

function niceTicks(min: number, max: number) {
  if (min === max) {
    const pad = Math.max(1, Math.abs(max) * 0.1)
    min = Math.max(0, min - pad)
    max += pad
  }
  const raw = (max - min) / 3
  const base = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * base).find((s) => s >= raw) || raw)
  const ticks: number[] = []
  for (let t = Math.floor(min / step) * step; t < max + step; t += step) ticks.push(t)
  return ticks
}

/** 单条折线，横轴按真实时间。悬停或用方向键看每个点。 */
export function LineChart({ points, label, height = 200, className }: { points: LinePoint[]; label: string; height?: number; className?: string }) {
  const [width, setWidth] = useState(600)
  const [active, setActive] = useState<number | null>(null)
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    setWidth(Math.max(160, el.clientWidth))
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(160, entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  if (points.length < 2) {
    return (
      <div ref={measure} style={{ height }} className={cn('flex flex-col items-center justify-center text-center', className)}>
        <span className="text-xs text-muted-foreground">
          {points.length === 0 ? '这个平台没有给这个数字' : '再同步一次就能看到变化'}
        </span>
      </div>
    )
  }

  const ticks = niceTicks(Math.min(...points.map((p) => p.value)), Math.max(...points.map((p) => p.value)))
  const lo = ticks[0]
  const hi = ticks[ticks.length - 1]
  const left = 8 + Math.max(...ticks.map((t) => formatNumber(t).length)) * 7
  const box = { x0: left, x1: width - 10, y0: 10, y1: height - 22 }
  const t0 = Date.parse(points[0].at)
  const t1 = Date.parse(points[points.length - 1].at)
  const x = (p: LinePoint) => box.x0 + ((Date.parse(p.at) - t0) / (t1 - t0 || 1)) * (box.x1 - box.x0)
  const y = (v: number) => box.y1 - ((v - lo) / (hi - lo)) * (box.y1 - box.y0)
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p).toFixed(1)},${y(p.value).toFixed(1)}`).join('')
  const last = points.length - 1
  const shown = active ?? last
  const at = points[shown]

  return (
    <div
      ref={measure}
      style={{ height }}
      tabIndex={0}
      role="group"
      aria-label={`${label}趋势，${formatTime(points[0].at)} ${formatNumber(points[0].value)}，到 ${formatTime(points[last].at)} ${formatNumber(points[last].value)}`}
      className={cn('relative rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
      onPointerMove={(e) => {
        const px = e.clientX - e.currentTarget.getBoundingClientRect().left
        let best = 0
        points.forEach((p, i) => {
          if (Math.abs(x(p) - px) < Math.abs(x(points[best]) - px)) best = i
        })
        setActive(best)
      }}
      onPointerLeave={() => setActive(null)}
      onBlur={() => setActive(null)}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
        if (!step) return
        e.preventDefault()
        setActive(Math.min(last, Math.max(0, shown + step)))
      }}
    >
      <svg width={width} height={height} className="absolute inset-0 max-w-full" aria-hidden="true">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={box.x0} x2={box.x1} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
            <text x={box.x0 - 6} y={y(t) + 3.5} textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">
              {formatNumber(t)}
            </text>
          </g>
        ))}
        <text x={box.x0} y={height - 5} className="fill-muted-foreground text-[10px]">{formatTime(points[0].at).split(' ')[0]}</text>
        <text x={box.x1} y={height - 5} textAnchor="end" className="fill-muted-foreground text-[10px]">
          {formatTime(points[last].at).split(' ')[0]}
        </text>
        {active !== null && <line x1={x(at)} x2={x(at)} y1={box.y0} y2={box.y1} className="stroke-muted-foreground/50" strokeWidth={1} />}
        <path d={path} fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(at)} cy={y(at.value)} r={5} className="fill-primary stroke-card" strokeWidth={2} />
      </svg>
      {active !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-lg"
          style={x(at) > width / 2 ? { right: width - x(at) + 10 } : { left: x(at) + 10 }}
        >
          <div className="font-semibold tabular-nums">{formatNumber(at.value)}</div>
          <div className="text-[11px] text-muted-foreground">{formatTime(at.at)}</div>
        </div>
      )}
    </div>
  )
}

/** 横条比大小：一种颜色，名字和数字都直接写出来 */
export function BarList({ rows, onSelect }: { rows: { id: string; label: string; value: number | null }[]; onSelect: (id: string) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.value || 0))
  return (
    <ul className="space-y-1">
      {rows.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            onClick={() => onSelect(r.id)}
            title={`${r.label}：${r.value == null ? '平台没有给这个数字' : r.value.toLocaleString('zh-CN')}`}
            className="grid w-full cursor-pointer grid-cols-[4.5rem_1fr_4.5rem] items-center gap-3 rounded-md px-1.5 py-1.5 text-left text-xs hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="truncate text-muted-foreground">{r.label}</span>
            <span className="h-3.5">
              {r.value ? <span className="block h-full rounded-r bg-(--primary-ink)" style={{ width: `${Math.max(0.6, (r.value / max) * 100)}%` }} /> : null}
            </span>
            <span className="text-right font-medium tabular-nums">{formatNumber(r.value)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
