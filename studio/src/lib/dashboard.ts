import { publishMs, sumMetric, type MetricKey, type TrendPoint, type WorkItem } from '@/lib/analytics'
import { shortDay, startOf, step, type Unit } from '../../../src/data/gains.mjs' // 和 ooomni data 用同一套规则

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

export const UNIT_LABELS: Record<Unit, string> = { day: '日', week: '周', month: '月' }
const UNIT_LIMIT: Record<Unit, number> = { day: 30, week: 12, month: 12 }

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
