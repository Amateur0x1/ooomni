import { useEffect, useState, type ReactNode } from 'react'
import { Image as ImageIcon, Loader2, Pencil, Plug, RefreshCw } from 'lucide-react'
import { AccountDialog } from '@/components/AccountDialog'
import { coverOf, type HomeAccount } from '@/components/AccountHome'
import { AccountAvatar, titleWithoutId } from '@/components/AppSidebar'
import { PlatformLogo, PlatformLogos } from '@/components/PlatformLogo'
import { SyncNotices } from '@/components/ConnectorsPage'
import { LineChart } from '@/components/charts'
import { ColumnChart, hideBroken, PlatformTable, signed, Switch, TopPosts } from '@/components/DashboardCharts'
import { PostDataDialog, type PostGroup } from '@/components/PostDataDialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  formatNumber, formatTime, publishMs, MAIN_METRICS, sumMetric,
  type MetricKey, type WorkItem,
} from '@/lib/analytics'
import { dailyGains, lastGain, pointsOf, publishBuckets, totalTrend, UNIT_LABELS, type Unit } from '@/lib/dashboard'
import { assetFolderLabel, PLATFORMS } from '@/lib/platformAssets'
import { boundPlatforms, useAnalytics } from '@/lib/useAnalytics'
import { cancelAnalyticsSync, startPostSync, type ExtensionPlatform } from '@/lib/xhsExtensionBridge'
import { cn } from '@/lib/utils'

function groupPosts(account: HomeAccount, items: WorkItem[]): PostGroup[] {
  const groups = new Map<string, PostGroup>()
  for (const item of items) {
    const post = account.posts.find((p) => p.id === item.postId)
    const key = post ? post.id : `${item.platform}:${item.id}`
    const g = groups.get(key)
    if (g) g.items.push(item)
    else
      groups.set(key, {
        key,
        postId: post?.id || null,
        title: post ? titleWithoutId(post) || post.id : item.title || '没有标题',
        cover: (post && coverOf(post)) || item.coverUrl,
        items: [item],
      })
  }
  return [...groups.values()]
}

function Panel({ title, note, action, className, children }: { title: string; note: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <Card className={cn('flex min-w-0 flex-col p-5', className)}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>
        </div>
        {action}
      </div>
      {children}
    </Card>
  )
}

export function Dashboard({
  account,
  projects,
  onAccountSaved,
  onOpenPost,
  openItem = null,
  onOpenConnectors,
  onItemOpened,
}: {
  account: HomeAccount
  projects: { id: string; name: string }[]
  onAccountSaved: () => Promise<unknown>
  onOpenPost: (postId: string) => void
  openItem?: string | null // 从日历点进来，直接打开这条
  onOpenConnectors: () => void
  onItemOpened?: () => void
}) {
  const [editing, setEditing] = useState(false)
  const analytics = useAnalytics(account.id)
  const { data, error, task, syncError, running, start, sync, change } = analytics
  const [view, setView] = useState<'all' | ExtensionPlatform>('all')
  const [metric, setMetric] = useState<MetricKey>('views')
  // 没选过就按时间跨度自动挑
  const [unit, setUnit] = useState<Unit | null>(null)
  const [trendMode, setTrendMode] = useState<'daily' | 'total'>('daily')
  const [sort, setSort] = useState<'new' | 'metric'>('new')
  const [openKey, setOpenKey] = useState<string | null>(openItem)
  useEffect(() => {
    if (openItem) onItemOpened?.()
  }, [openItem, onItemOpened])

  if (error && !data) return <Card className="p-10 text-center text-sm text-muted-foreground">数据读不出来：{error}</Card>
  if (!data) return <div className="flex justify-center p-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="正在读取数据" /></div>

  const bound = boundPlatforms(data)
  const withData = bound.filter((p) => data.platforms[p])
  const current = view !== 'all' && bound.includes(view) ? view : 'all'
  const scope = current === 'all' ? withData : withData.filter((p) => p === current)
  const items = scope.flatMap((p) => data.platforms[p]?.items || [])
  const only = current !== 'all' ? current : withData.length === 1 ? withData[0] : null
  const metricLabel = MAIN_METRICS.find((m) => m.key === metric)?.label || ''

  const synced = (p: ExtensionPlatform, key: MetricKey) => {
    const times = new Map((data.platforms[p]?.items || []).map((i) => [`${p}:${i.id}`, publishMs(i.publishTime)]))
    return {
      syncs: (data.trends[p] || []).map((t) => t.at),
      items: Object.entries(data.itemTrends)
        .filter(([id]) => id.startsWith(`${p}:`))
        .map(([id, t]) => ({ published: times.get(id) || 0, points: pointsOf(t, key) })),
    }
  }
  // 和上一次同步比；只算两次都有数字的平台
  const delta = (key: MetricKey | 'followers') => {
    const diffs = scope.flatMap((p) => {
      if (key !== 'followers') return lastGain(synced(p, key)) ?? []
      const pts = pointsOf(data.trends[p], key)
      return pts.length < 2 ? [] : [pts[pts.length - 1].value - pts[pts.length - 2].value]
    })
    return diffs.length ? diffs.reduce((a, b) => a + b, 0) : null
  }
  const followers = (current === 'all' ? bound : [current]).map((p) => data.bindings[p]?.followers).filter((v): v is number => typeof v === 'number')
  const groups = groupPosts(account, items).sort((a, b) =>
    sort === 'metric'
      ? (sumMetric(b.items, metric) ?? -1) - (sumMetric(a.items, metric) ?? -1)
      : Math.max(...b.items.map((i) => publishMs(i.publishTime))) - Math.max(...a.items.map((i) => publishMs(i.publishTime))),
  )
  const opened = groupPosts(account, withData.flatMap((p) => data.platforms[p]?.items || [])).find((g) => g.items.some((i) => `${i.platform}:${i.id}` === openKey))

  const anyChange = [...MAIN_METRICS.map((m) => m.key), 'followers' as const].some((k) => delta(k) != null)
  const trend = totalTrend(scope.map((p) => pointsOf(data.trends[p], metric)))
  const published = publishBuckets(items, metric, unit)
  const showPublished = published.buckets.length > (unit ? 0 : 1)
  const gains = dailyGains(scope.map((p) => synced(p, metric)))
  const top = groups
    .map((g) => ({ g, value: sumMetric(g.items, metric) }))
    .filter((x): x is { g: PostGroup; value: number } => Boolean(x.value))
    .sort((a, b) => b.value - a.value)
    // 和旁边那格的行数差不多，两格才一样高
    .slice(0, only ? 5 : Math.min(5, Math.max(3, withData.filter((p) => sumMetric(data.platforms[p]?.items || [], metric) != null).length)))
    .map(({ g, value }) => ({
      key: g.key,
      title: g.title,
      cover: g.cover,
      platforms: PLATFORMS.filter((p) => g.items.some((i) => i.platform === p)),
      value,
      onOpen: () => setOpenKey(`${g.items[0].platform}:${g.items[0].id}`),
    }))

  const stat = (label: string, value: number | null, change: number | null, key?: MetricKey) => {
    const inner = (
      <>
        <span className="block text-xs text-muted-foreground">{label}</span>
        <span className="mt-1 block text-2xl font-semibold tracking-tight">{formatNumber(value)}</span>
        {anyChange && (
          <span className="mt-0.5 block h-4 text-[11px] text-muted-foreground">{change == null ? '' : change === 0 ? '和上次一样' : `比上次 ${signed(change)}`}</span>
        )}
      </>
    )
    const cls = 'rounded-xl border bg-card px-4 py-3 text-left'
    return key ? (
      <button
        key={label}
        type="button"
        aria-pressed={metric === key}
        onClick={() => setMetric(key)}
        className={cn(cls, 'cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', metric === key ? 'border-primary' : 'border-border hover:border-primary/40')}
      >
        {inner}
      </button>
    ) : (
      <div key={label} className={cn(cls, 'border-border')}>{inner}</div>
    )
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label="编辑头像和资料"
          title="编辑头像和资料"
          className="group relative shrink-0 cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <AccountAvatar account={account} className="h-14 w-14 rounded-2xl text-xl" />
          <span className="absolute -bottom-1 -right-1 rounded-full border border-border bg-popover p-1 text-muted-foreground group-hover:text-foreground">
            <Pencil className="h-3 w-3" />
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold tracking-tight">{account.name}</h1>
          {account.profile.bio && <p className="mt-0.5 line-clamp-2 text-sm text-foreground/80">{account.profile.bio}</p>}
          {account.project.name !== account.name && <p className="mt-0.5 text-xs text-muted-foreground">项目 · {account.project.name}</p>}
        </div>
        {bound.length > 0 &&
          (running ? (
            <Button variant="outline" onClick={() => cancelAnalyticsSync().catch(() => {})}>
              <Loader2 className="h-4 w-4 animate-spin" />
              停止同步
            </Button>
          ) : (
            <Button onClick={() => sync(current === 'all' ? bound : [current])}>
              <RefreshCw className="h-4 w-4" />
              {current === 'all' ? '同步全部平台' : `同步${assetFolderLabel(current)}`}
            </Button>
          ))}
      </header>

      <SyncNotices account={account} analytics={analytics} />

      {withData.length > 0 && (
        <>
          <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1" role="group" aria-label="看哪个平台">
            {(['all', ...bound] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={current === p}
                onClick={() => setView(p)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  current === p ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {p !== 'all' && <PlatformLogo platform={p} />}
                {p === 'all' ? '汇总' : assetFolderLabel(p)}
              </button>
            ))}
          </div>
        </>
      )}

      {withData.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {MAIN_METRICS.map((m) => stat(m.label, sumMetric(items, m.key), delta(m.key), m.key))}
            {stat('粉丝', followers.length ? followers.reduce((a, b) => a + b, 0) : null, delta('followers'))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {!only && (
              <Panel title={`各平台${metricLabel}`} note="每个平台最近 40 条作品的合计，点一行只看这个平台" className={cn(!top.length && 'lg:col-span-2')}>
                <PlatformTable
                  rows={withData.map((p) => ({ id: p, value: sumMetric(data.platforms[p]?.items || [], metric), change: lastGain(synced(p, metric)), points: pointsOf(data.trends[p], metric) }))}
                  onSelect={setView}
                />
              </Panel>
            )}
            {top.length > 0 && (
              <Panel title={`${metricLabel}最多的作品`} note={only ? `${assetFolderLabel(only)}最近 40 条里的前 ${top.length} 名` : '同一条作品在各平台的数字加在一起'} className={cn(only && !showPublished && 'lg:col-span-2')}>
                <TopPosts posts={top} />
              </Panel>
            )}
            {showPublished && (
              <Panel
                title={`每${UNIT_LABELS[published.unit]}发布的作品，拿到多少${metricLabel}`}
                note={`按发布时间分组，是到现在为止的合计${published.cut ? `，只显示最近 ${published.buckets.length} ${{ day: '天', week: '周', month: '个月' }[published.unit]}` : ''}${published.undated ? `。有 ${published.undated} 条认不出发布时间，没算进来` : ''}`}
                action={<Switch label="按什么分组" options={(['day', 'week', 'month'] as const).map((u) => ({ value: u, label: UNIT_LABELS[u] }))} value={published.unit} onChange={setUnit} />}
                // 单独一个平台没有「各平台」那格，这格正好补上；凑不成一对时占满整行
                className={cn(only ? 'lg:order-first' : trend.length < 2 && 'lg:col-span-2')}
              >
                <ColumnChart buckets={published.buckets} label={`每${UNIT_LABELS[published.unit]}发布的作品的${metricLabel}`} height={only ? Math.max(220, top.length * 60) : 220} />
              </Panel>
            )}
            {trend.length > 1 && (
              <Panel
                title={`${only ? assetFolderLabel(only) : '全部平台'}${trendMode === 'daily' ? '每天新增' : '累计'}${metricLabel}`}
                note={`${trendMode === 'daily' ? '和上次同步比，算在同步那天' : '每次同步记一个点'}${only && data.platforms[only] ? `，更新于 ${formatTime(data.platforms[only]!.scrapedAt)}` : ''}`}
                action={<Switch label="看新增还是累计" options={[{ value: 'daily', label: '每天新增' }, { value: 'total', label: '累计' }]} value={trendMode} onChange={setTrendMode} />}
                className={cn((only || !showPublished) && 'lg:col-span-2')}
              >
                {trendMode === 'daily' && gains.length > 0 ? (
                  <ColumnChart buckets={gains} label={`每天新增${metricLabel}`} />
                ) : (
                  <LineChart points={trend} label={metricLabel} height={220} />
                )}
              </Panel>
            )}
          </div>
          {trend.length < 2 && <p className="text-xs text-muted-foreground">再同步一次，这里就能看到每天新增多少{metricLabel}。</p>}

          <section className="space-y-3">
            <div className="flex items-center gap-1">
              <h2 className="flex-1 text-sm font-semibold">帖子 <span className="font-normal text-muted-foreground">{groups.length}</span></h2>
              {(['new', 'metric'] as const).map((s) => (
                <Button key={s} size="sm" variant={sort === s ? 'secondary' : 'ghost'} aria-pressed={sort === s} onClick={() => setSort(s)}>
                  {s === 'new' ? '最新' : `${metricLabel}最多`}
                </Button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {groups.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => setOpenKey(`${g.items[0].platform}:${g.items[0].id}`)}
                  className="flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="relative flex aspect-video w-full items-center justify-center overflow-hidden bg-muted/60">
                    {g.cover ? (
                      <>
                        <img src={g.cover} alt="" loading="lazy" referrerPolicy="no-referrer" onError={hideBroken} className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-xl" />
                        <img src={g.cover} alt="" loading="lazy" referrerPolicy="no-referrer" onError={hideBroken} className="relative h-full w-full object-contain" />
                      </>
                    ) : (
                      <ImageIcon className="h-7 w-7 text-muted-foreground/40" />
                    )}
                  </span>
                  <span className="flex flex-1 flex-col gap-2.5 p-3.5">
                    <span className="line-clamp-2 text-sm font-semibold leading-snug">{g.title}</span>
                    <span className="mt-auto grid grid-cols-3 gap-2">
                      {(['views', 'likes', 'comments'] as const).map((k) => (
                        <span key={k}>
                          <span className="block text-sm font-semibold">{formatNumber(sumMetric(g.items, k))}</span>
                          <span className="block text-[11px] text-muted-foreground">{k === 'views' ? '播放' : k === 'likes' ? '点赞' : '评论'}</span>
                        </span>
                      ))}
                    </span>
                    <PlatformLogos platforms={PLATFORMS.filter((p) => g.items.some((i) => i.platform === p))} className="h-[18px] w-[18px]" />
                  </span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      {withData.length === 0 && (
        <Card className="flex flex-col items-center gap-4 p-12 text-center text-sm text-muted-foreground">
          {bound.length === 0 ? '还没有连接平台，连上之后这里就有数据。' : '平台已经连上了，同步一次就能看到数据。'}
          {bound.length === 0 && (
            <Button onClick={onOpenConnectors}>
              <Plug className="h-4 w-4" />
              去连接平台
            </Button>
          )}
        </Card>
      )}

      {editing && <AccountDialog account={account} projects={projects} bindings={data.bindings} onSaved={onAccountSaved} onClose={() => setEditing(false)} />}

      {opened && (
        <PostDataDialog
          group={opened}
          analytics={data}
          posts={account.posts}
          task={task}
          syncError={syncError}
          onSync={(i) => start(() => startPostSync({ projectId: account.id, platform: i.platform, id: i.id, url: i.url, title: i.title }))}
          onLink={(i, postId) => {
            setOpenKey(`${i.platform}:${i.id}`)
            change('link', { platform: i.platform, itemId: i.id, postId })
          }}
          onOpenPost={onOpenPost}
          onClose={() => setOpenKey(null)}
        />
      )}
    </div>
  )
}
