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
  name: string
  count: number
  value: number
}

/** 按发布时间分组：时间跨度短按周，长按月；中间没发的也留着位置。 */
export function publishBuckets(items: WorkItem[], metric: MetricKey): { unit: '周' | '月'; buckets: Bucket[]; undated: number } {
  const known = items.filter((i) => typeof i.metrics[metric] === 'number')
  const dated = known.map((i) => ({ i, ms: publishMs(i.publishTime) })).filter((x) => x.ms > 0)
  const undated = known.length - dated.length
  if (!dated.length) return { unit: '月', buckets: [], undated }
  const times = dated.map((x) => x.ms)
  const weekly = Math.max(...times) - Math.min(...times) < 75 * 86_400_000
  const startOf = (ms: number) => {
    const d = new Date(ms)
    return weekly ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)) : new Date(d.getFullYear(), d.getMonth(), 1)
  }
  const next = (d: Date) => (weekly ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7) : new Date(d.getFullYear(), d.getMonth() + 1, 1))
  const end = startOf(Math.max(...times))
  let buckets: Bucket[] = []
  for (let d = startOf(Math.min(...times)); d <= end; d = next(d)) {
    const inside = dated.filter((x) => startOf(x.ms).getTime() === d.getTime()).map((x) => x.i)
    const day = `${d.getMonth() + 1}/${d.getDate()}`
    buckets.push({
      key: d.toISOString(),
      label: weekly ? day : `${d.getMonth() + 1}月`,
      name: weekly ? `${day} 那一周` : `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`,
      count: inside.length,
      value: sumMetric(inside, metric) ?? 0,
    })
  }
  buckets = buckets.slice(-12)
  return { unit: weekly ? '周' : '月', buckets, undated }
}
