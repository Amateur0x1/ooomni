import type { ExtensionPlatform } from '@/lib/xhsExtensionBridge'

export interface PlatformIdentity {
  id: string | null
  name: string
  handle?: string
  avatarUrl?: string
  followers?: number | null
}
export interface PostComment {
  author: string
  text: string
  time: string
  likes: number | null
}
export interface WorkItem {
  platform: ExtensionPlatform
  id: string
  title: string
  publishTime: string
  duration: string | null
  coverUrl: string
  url: string
  metrics: Record<string, number | null | undefined>
  postId: string | null
  comments: PostComment[] | null
  commentsAt: string | null
}
export interface TrendPoint {
  at: string
  views: number | null
  likes: number | null
  comments: number | null
  collects?: number | null
  shares?: number | null
  followers?: number | null
}
export interface AccountAnalytics {
  projectId: string
  bindings: Partial<Record<ExtensionPlatform, PlatformIdentity>>
  pending: Partial<Record<ExtensionPlatform, { syncedAt: string; identity: PlatformIdentity | null; count: number }>>
  platforms: Partial<Record<ExtensionPlatform, { scrapedAt: string; items: WorkItem[] }>>
  trends: Partial<Record<ExtensionPlatform, TrendPoint[]>>
  itemTrends: Record<string, TrendPoint[]>
}

export type MetricKey = 'views' | 'likes' | 'comments' | 'collects' | 'shares'
export const MAIN_METRICS: { key: MetricKey; label: string }[] = [
  { key: 'views', label: '播放 / 阅读' },
  { key: 'likes', label: '点赞' },
  { key: 'comments', label: '评论' },
  { key: 'collects', label: '收藏' },
  { key: 'shares', label: '分享' },
]
// 弹窗里的细分数据；没有的不显示
export const EXTRA_METRICS: { key: string; label: string; unit?: string }[] = [
  { key: 'impressions', label: '曝光' },
  { key: 'coverCtr', label: '封面点击率', unit: '%' },
  { key: 'newFollowers', label: '涨粉' },
  { key: 'avgWatchSec', label: '人均观看', unit: ' 秒' },
  { key: 'completionRate', label: '完播率', unit: '%' },
  { key: 'bounce2sRate', label: '2 秒跳出率', unit: '%' },
  { key: 'avgPlayRatio', label: '平均播放占比', unit: '%' },
  { key: 'danmaku', label: '弹幕' },
  { key: 'coins', label: '投币' },
  { key: 'recommends', label: '在看' },
  { key: 'reprints', label: '转载' },
]

/** 平台没给的数字不当成 0：全都没有就是 null */
export function sumMetric(items: { metrics: WorkItem['metrics'] }[], key: string): number | null {
  const known = items.map((i) => i.metrics[key]).filter((v): v is number => typeof v === 'number')
  return known.length ? known.reduce((a, b) => a + b, 0) : null
}

export function formatNumber(n: number | null | undefined): string {
  if (n == null) return '—'
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)} 亿`
  if (n >= 1e5) return `${(n / 1e4).toFixed(1)} 万`
  return n.toLocaleString('zh-CN')
}

export function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

/** 各平台写时间的方式不一样，前面可能还带着「定时发布」这类字；认不出就是 0 */
export function publishMs(s: string): number {
  const m = s.match(/(\d{4})[-/年.](\d{1,2})[-/月.](\d{1,2})日?(?:\s+(\d{1,2}):(\d{2}))?/)
  if (m && !s.includes('T')) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime()
  return Date.parse(s) || 0
}

async function parse(res: Response) {
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  // 重启之前的旧后台没有这些字段
  if (!data.bindings) throw new Error('Studio 后台还是旧版，重启后再看')
  return data as AccountAnalytics
}

export const loadAnalytics = (projectId: string) =>
  fetch(`/api/analytics?projectId=${encodeURIComponent(projectId)}`, { cache: 'no-store' }).then(parse)

export const changeAnalytics = (action: 'confirm' | 'discard' | 'unbind' | 'link', body: Record<string, unknown>) =>
  fetch(`/api/analytics/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(parse)
