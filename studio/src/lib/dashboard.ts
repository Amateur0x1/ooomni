import { publishMs, sumMetric, type MetricKey, type TrendPoint, type WorkItem } from '@/lib/analytics'

export interface ChartPoint {
  at: string
  value: number
}
export const pointsOf = (trend: TrendPoint[] | undefined, key: MetricKey | 'followers'): ChartPoint[] =>
  (trend || []).flatMap((p) => (p[key] == null ? [] : [{ at: p.at, value: p[key] as number }]))

const SAME_SYNC = 30 * 60_000

/** 几个平台加起来的变化。每个平台都有数字以后才开始算，免得新连一个平台看起来像突然涨了。 */
export function totalTrend(trends: ChartPoint[][]): ChartPoint[] {
  const known = trends.filter((t) => t.length)
  const events = known.flatMap((t, i) => t.map((p) => ({ ...p, i }))).sort((a, b) => a.at.localeCompare(b.at))
  const last: number[] = []
  const out: ChartPoint[] = []
  for (const e of events) {
    last[e.i] = e.value
    if (Object.keys(last).length < known.length) continue
    const point = { at: e.at, value: last.reduce((a, b) => a + b, 0) }
    // 一次同步里各平台先后写入，算成一个点
    if (out.length && Date.parse(e.at) - Date.parse(out[out.length - 1].at) < SAME_SYNC) out[out.length - 1] = point
    else out.push(point)
  }
  return out
}

export interface Bucket {
  key: string
  label: string
  /** 悬停时显示的全名，例如「12 月 3 日」 */
  name: string
  value: number
  /** 名字后面补一句，例如「3 条作品」 */
  detail?: string
  /** 这一格没有数字时说明原因，不当成 0 */
  empty?: string
}

export type Unit = 'day' | 'week' | 'month'
export const UNIT_LABELS: Record<Unit, string> = { day: '日', week: '周', month: '月' }
const UNIT_LIMIT: Record<Unit, number> = { day: 30, week: 12, month: 12 }

const startOf = (ms: number, unit: Unit) => {
  const d = new Date(ms)
  if (unit === 'month') return new Date(d.getFullYear(), d.getMonth(), 1)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (unit === 'week' ? (d.getDay() + 6) % 7 : 0))
}
const step = (d: Date, unit: Unit, n = 1) =>
  unit === 'month' ? new Date(d.getFullYear(), d.getMonth() + n, 1) : new Date(d.getFullYear(), d.getMonth(), d.getDate() + n * (unit === 'week' ? 7 : 1))
const shortDay = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`

/** 按发布时间分组。没指定单位时，时间跨度短按周，长按月；中间没发的也留着位置。 */
export function publishBuckets(items: WorkItem[], metric: MetricKey, wanted?: Unit | null): { unit: Unit; buckets: Bucket[]; undated: number; cut: boolean } {
  const known = items.filter((i) => typeof i.metrics[metric] === 'number')
  const dated = known.map((i) => ({ i, ms: publishMs(i.publishTime) })).filter((x) => x.ms > 0)
  const undated = known.length - dated.length
  if (!dated.length) return { unit: wanted || 'month', buckets: [], undated, cut: false }
  const first = Math.min(...dated.map((x) => x.ms))
  const last = Math.max(...dated.map((x) => x.ms))
  const unit = wanted || (last - first < 75 * 86_400_000 ? 'week' : 'month')
  const end = startOf(last, unit)
  const earliest = step(end, unit, 1 - UNIT_LIMIT[unit])
  const cut = startOf(first, unit) < earliest
  const buckets: Bucket[] = []
  for (let d = cut ? earliest : startOf(first, unit); d <= end; d = step(d, unit)) {
    const inside = dated.filter((x) => startOf(x.ms, unit).getTime() === d.getTime()).map((x) => x.i)
    buckets.push({
      key: d.toISOString(),
      label: unit === 'month' ? `${d.getMonth() + 1}月` : shortDay(d),
      name: unit === 'month' ? `${d.getFullYear()} 年 ${d.getMonth() + 1} 月` : unit === 'week' ? `${shortDay(d)} 那一周` : shortDay(d),
      value: sumMetric(inside, metric) ?? 0,
      ...(inside.length ? { detail: `${inside.length} 条作品` } : { empty: '没有发布' }),
    })
  }
  return { unit, buckets, undated, cut }
}

export interface SyncedPlatform {
  /** 每次同步的时间 */
  syncs: string[]
  /** 每条作品历次同步的数字；published 是发布时间，认不出是 0 */
  items: { published: number; points: ChartPoint[] }[]
}

const dayOf = (at: string) => startOf(Date.parse(at), 'day').getTime()

/**
 * 逐条作品和上一次比，得到每次同步新增了多少。
 * 不能直接拿合计相减：合计只含最近 40 条，旧作品被挤出去会变成负数。
 */
function itemGains({ syncs, items }: SyncedPlatform): ChartPoint[] {
  const order = [...syncs].sort()
  return items.flatMap(({ published, points }) =>
    points.flatMap((p, i) => {
      const before = order[order.indexOf(p.at) - 1]
      if (!before) return []
      if (i > 0) return [{ at: p.at, value: p.value - points[i - 1].value }]
      // 上次同步之后才发的，全部算新增；早就发了只是这次才读到的，不算
      return published >= dayOf(before) ? [{ at: p.at, value: p.value }] : []
    }),
  )
}

/** 最近一次同步比上一次多了多少；比不出来是 null */
export function lastGain(platform: SyncedPlatform): number | null {
  const last = [...platform.syncs].sort().pop()
  const gains = itemGains(platform).filter((g) => g.at === last)
  return gains.length ? gains.reduce((a, g) => a + g.value, 0) : null
}

/** 每天新增：每次同步新增的数字，算到同步那天 */
export function dailyGains(platforms: SyncedPlatform[]): Bucket[] {
  const days = new Map<number, { value: number; since: number }>()
  for (const { syncs } of platforms) {
    const order = [...syncs].sort()
    order.slice(1).forEach((at, i) => {
      const day = dayOf(at)
      const old = days.get(day)
      days.set(day, { value: 0, since: Math.min(old?.since ?? Infinity, dayOf(order[i])) })
    })
  }
  for (const g of platforms.flatMap(itemGains)) days.get(dayOf(g.at))!.value += g.value
  if (!days.size) return []
  const end = new Date(Math.max(...days.keys()))
  const earliest = Math.max(Math.min(...days.keys()), step(end, 'day', 1 - UNIT_LIMIT.day).getTime())
  const out: Bucket[] = []
  for (let d = new Date(earliest); d <= end; d = step(d, 'day')) {
    const day = days.get(d.getTime())
    const next = day && step(new Date(day.since), 'day')
    out.push({
      key: d.toISOString(),
      label: shortDay(d),
      // 中间几天没同步，分不出每天各多少，就写明是合计
      name: next && next < d ? `${shortDay(next)} 到 ${shortDay(d)} 的合计` : shortDay(d),
      value: day?.value ?? 0,
      ...(day ? {} : { empty: '这天没有同步' }),
    })
  }
  return out
}
