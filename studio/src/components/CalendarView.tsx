import { useEffect, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { platformsOf, type HomePost } from '@/components/AccountHome'
import { PlatformLogo, PlatformLogos } from '@/components/PlatformLogo'
import { ForecastReview } from '@/components/ForecastReview'
import { ScheduleDialog } from '@/components/ScheduleDialog'
import { PublishBadges } from '@/components/CalendarPublishInfo'
import { Button } from '@/components/ui/button'
import { formatNumber, loadAnalytics, publishMs, type AccountAnalytics, type WorkItem } from '@/lib/analytics'
import { offText, useForecasts } from '@/lib/forecast'
import { assetFolderLabel, PLATFORMS } from '@/lib/platformAssets'
import type { ExtensionPlatform } from '@/lib/xhsExtensionBridge'
import type { PostPublishConfig } from '@/lib/publishConfig'
import {
  monthDays,
  saveScheduleItem,
  shiftMonth,
  STATUS_LABEL,
  toDateKey,
  type ScheduleItem,
  type ScheduleStatus,
} from '@/lib/schedule'
import { cn } from '@/lib/utils'

interface CalendarProject {
  id: string
  name: string
  schedule: ScheduleItem[]
  posts: HomePost[]
}

interface Entry extends ScheduleItem {
  hasPost: boolean
  planned: boolean // false = only known from publish.json, so it cannot be moved here
  platformTime: string // timer set in the publish config, when it differs from the plan
  config?: PostPublishConfig
  platforms: ExtensionPlatform[]
  live: WorkItem[] // 平台上同步回来的同一条作品
}

const itemKey = (i: WorkItem) => `${i.platform}:${i.id}`
const sameTitle = (a: string, b: string) => {
  const clean = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
  return clean(a).length >= 4 && clean(a) === clean(b)
}

/** 把平台上的历史放进日历：能对上排期的合成一条，其余按发布那天单独放。 */
function addHistory(entries: Entry[], items: WorkItem[]): Entry[] {
  const now = Date.now()
  const today = toDateKey(new Date())
  const out = entries.map((e) => ({ ...e, live: [...e.live] }))
  const rest = new Map<string, Entry>()
  for (const item of [...items].sort((a, b) => publishMs(a.publishTime) - publishMs(b.publishTime))) {
    const ms = publishMs(item.publishTime)
    if (!ms) continue
    const at = localDateTime(new Date(ms).toISOString())
    const waiting = ms > now
    const plan = out.find((e) => (item.postId ? e.id === item.postId : sameTitle(e.title, item.title)))
    if (plan && waiting && plan.status !== 'published') {
      // 平台上已经定了时：日期以你的排期为准，不一样就提醒
      if (!plan.platforms.includes(item.platform)) plan.platforms = [...plan.platforms, item.platform]
      if (`${plan.date} ${plan.time}` !== `${at.date} ${at.time}`) plan.platformTime = `${at.date} ${at.time}`
      continue
    }
    // 还排在今天以后的，是打算再发一次，不去动它
    if (plan && !waiting && (plan.status === 'published' || plan.date < today) && (!plan.live.length || plan.date === at.date)) {
      if (!plan.live.length) Object.assign(plan, at, { status: 'published', platformTime: '' })
      plan.live.push(item)
      continue
    }
    const key = `${item.postId || item.title || item.id}|${at.date}`
    const same = rest.get(key)
    if (same) {
      same.live.push(item)
      if (!same.platforms.includes(item.platform)) same.platforms.push(item.platform)
      continue
    }
    rest.set(key, {
      id: `live:${itemKey(item)}`,
      ...at,
      title: item.title || '没有标题',
      kind: '',
      status: waiting ? 'ready' : 'published',
      note: '',
      hasPost: Boolean(item.postId),
      planned: false,
      platformTime: '',
      platforms: [item.platform],
      live: [item],
    })
  }
  // 平台上看得到的才是真发了的
  for (const e of out) if (e.live.length) e.platforms = PLATFORMS.filter((p) => e.live.some((i) => i.platform === p))
  return [...out, ...rest.values()].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
}

const STATUS_STYLE: Record<ScheduleStatus, string> = {
  idea: 'border-dashed border-border bg-transparent',
  making: 'border-amber-500/50 bg-amber-500/10',
  ready: 'border-primary/60 bg-primary/15',
  published: 'border-emerald-600/40 bg-emerald-600/10',
}
const DOT: Record<ScheduleStatus, string> = {
  idea: 'bg-muted-foreground',
  making: 'bg-amber-500',
  ready: 'bg-(--primary-ink)',
  published: 'bg-emerald-600',
}
function localDateTime(iso?: string) {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return { date: '', time: '' }
  return { date: toDateKey(d), time: d.toTimeString().slice(0, 5) }
}

function buildEntries(project: CalendarProject): Entry[] {
  const posts = new Map(project.posts.map((p) => [p.id, p]))
  const entries: Entry[] = project.schedule.map((item) => {
    const cfg = posts.get(item.id)?.publishConfig
    const timer = [cfg?.xhs, cfg?.douyin].find((c) => c?.scheduleEnabled)?.scheduleTime || ''
    const published = cfg?.status === 'published'
    const at = published ? localDateTime(cfg?.publishedAt) : { date: '', time: '' }
    return {
      ...item,
      date: at.date || item.date,
      time: at.time || item.time,
      status: published ? 'published' : item.status,
      hasPost: posts.has(item.id),
      config: cfg,
      planned: true,
      platforms: item.platforms?.length ? item.platforms : posts.has(item.id) ? platformsOf(posts.get(item.id)!) : [],
      live: [],
      platformTime: !published && timer && timer !== `${item.date} ${item.time}` ? timer : '',
    }
  })
  const known = new Set(entries.map((e) => e.id))
  for (const p of project.posts) {
    if (known.has(p.id)) continue
    const cfg = p.publishConfig
    const timer = [cfg?.xhs, cfg?.douyin].find((c) => c?.scheduleEnabled)?.scheduleTime || ''
    const published = cfg?.status === 'published'
    const at = published
      ? localDateTime(cfg?.publishedAt)
      : { date: timer.slice(0, 10), time: timer.slice(11, 16) }
    if (!at.date) continue
    entries.push({
      id: p.id,
      ...at,
      title: p.title,
      kind: '',
      status: published ? 'published' : 'ready',
      note: '',
      hasPost: true,
      config: cfg,
      planned: false,
      platforms: platformsOf(p),
      live: [],
      platformTime: '',
    })
  }
  return entries.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
}

export function CalendarView({
  projects,
  projectId,
  month,
  onNavigate,
  onOpenPost,
  onOpenData,
  onScheduleChange,
}: {
  projects: CalendarProject[]
  projectId: string | null
  month: string
  onNavigate: (projectId: string, month: string) => void
  onOpenPost: (projectId: string, postId: string) => void
  onOpenData: (projectId: string, itemKey: string | null) => void
  onScheduleChange: (projectId: string, schedule: ScheduleItem[]) => void
}) {
  const today = toDateKey(new Date())
  const project = projects.find((p) => p.id === projectId) || projects.find((p) => p.schedule?.length) || projects[0]
  const [editing, setEditing] = useState<{ item: ScheduleItem; isNew: boolean } | null>(null)
  const [dropDay, setDropDay] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [platform, setPlatform] = useState<'all' | ExtensionPlatform>('all')
  const [analytics, setAnalytics] = useState<AccountAnalytics | null>(null)
  const [historyError, setHistoryError] = useState('')
  const accountId = project?.id
  const forecasts = useForecasts(accountId)
  const [review, setReview] = useState(false)

  useEffect(() => {
    if (!accountId) return
    let alive = true
    setAnalytics(null)
    setPlatform('all')
    const load = () =>
      loadAnalytics(accountId).then(
        (d) => {
          if (!alive) return
          setAnalytics(d)
          setHistoryError('')
        },
        (e) => alive && setHistoryError(String(e?.message || e)),
      )
    load()
    window.addEventListener('studio:refresh', load)
    return () => {
      alive = false
      window.removeEventListener('studio:refresh', load)
    }
  }, [accountId])

  if (!project) return null
  if (!project.schedule) {
    return <p className="text-sm text-muted-foreground">Studio 服务还是旧版本，重启 Studio 后刷新这一页。</p>
  }

  const history = PLATFORMS.flatMap((p) => analytics?.platforms[p]?.items || [])
  const undated = history.filter((i) => !publishMs(i.publishTime)).length
  const all = addHistory(buildEntries(project), history)
  const used = PLATFORMS.filter((p) => all.some((e) => e.platforms.includes(p)))
  const current = platform !== 'all' && used.includes(platform) ? platform : 'all'
  const entries = current === 'all' ? all : all.filter((e) => !e.date || e.platforms.includes(current))
  const hidden = all.length - entries.length ? all.filter((e) => e.date && !e.platforms.length).length : 0
  const pool = entries.filter((e) => !e.date)
  const days = monthDays(month)
  const upcoming = entries.filter((e) => e.date >= today && e.status !== 'published')
  const next = upcoming[0]

  const run = async (job: () => Promise<ScheduleItem[]>) => {
    setError('')
    try {
      onScheduleChange(project.id, await job())
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }

  const drop = (e: React.DragEvent, date: string) => {
    e.preventDefault()
    setDropDay(null)
    const item = project.schedule.find((i) => i.id === e.dataTransfer.getData('text/plain'))
    if (item && item.date !== date) run(() => saveScheduleItem(project.id, { ...item, date }))
  }
  const dropProps = (key: string, date: string) => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      if (dropDay !== key) setDropDay(key)
    },
    onDragLeave: () => setDropDay(null),
    onDrop: (e: React.DragEvent) => drop(e, date),
  })

  const add = (date: string) =>
    setEditing({
      isNew: true,
      item: { id: '', date, time: '18:00', title: '', kind: '', status: 'idea', note: '' },
    })

  const cover = (e: Entry) => e.config?.xhs.coverUrl || e.config?.douyin.coverUrl || e.live[0]?.coverUrl

  /** 卡片上的一行：没发的写我猜多少，发了的写差多少 */
  const forecastLine = (e: Entry) => {
    const rows = forecasts.data?.rows.filter((r) => r.item === e.id && (current === 'all' || r.platform === current)) || []
    const mine = rows.filter((r) => r.me?.views != null)
    const done = mine.filter((r) => r.actual && r.me?.off)
    if (done.length === 1) return offText(done[0].me!.views!, done[0].actual!.views, done[0].me!.off!)
    if (done.length) return `${done.length} 个平台有结果`
    if (mine.length) return `我猜 ${formatNumber(mine.reduce((n, r) => n + r.me!.views!, 0))}`
    if (rows.some((r) => r.ai?.hidden)) return 'AI 猜好了，等你猜'
    return forecasts.data && e.planned && e.date >= today && e.status !== 'published' ? '还没预测' : ''
  }

  const chip = (e: Entry) => (
    <button
      key={e.id}
      draggable={e.planned && e.status !== 'published'}
      onDragStart={(ev) => ev.dataTransfer.setData('text/plain', e.id)}
      onClick={() => {
        const item = project.schedule.find((i) => i.id === e.id)
        if (item) setEditing({ item, isNew: false })
        else if (e.live.length) onOpenData(project.id, itemKey(e.live[0]))
        else onOpenPost(project.id, e.id)
      }}
      title={e.title}
      className={cn(
        'block w-full cursor-pointer rounded-lg border px-2 py-1.5 text-left transition-colors hover:border-primary',
        STATUS_STYLE[e.status],
      )}
    >
      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT[e.status])} />
        {/^M\d+$/.test(e.id) && <span className="font-semibold text-foreground">{e.id}</span>}
        {e.date && <span>{e.time}</span>}
        <span className="truncate">{e.kind}</span>
        {e.platformTime && <AlertTriangle className="ml-auto h-3 w-3 shrink-0 text-amber-500" />}
      </span>
      <span className="mt-0.5 line-clamp-3 text-xs font-medium leading-snug">{e.title}</span>
      {forecastLine(e) && <span className="mt-1 block text-[10px] tabular-nums text-muted-foreground">{forecastLine(e)}</span>}
      {(e.config || e.live.length > 0 || e.platforms.length > 0) && (
        <span className="mt-1.5 flex items-center gap-1.5">
          {cover(e) && (
            <img src={cover(e)} alt="" referrerPolicy="no-referrer" loading="lazy" className="aspect-[3/4] w-7 shrink-0 rounded border border-border object-cover" />
          )}
          <span className="min-w-0 space-y-1">
            {e.config && e.status !== 'published' && <PublishBadges config={e.config} only={e.platforms} />}
            <PlatformLogos platforms={e.config && e.status !== 'published' ? e.platforms.filter((p) => p !== 'xhs' && p !== 'douyin') : e.platforms} />
            {e.live.some((i) => i.metrics.views != null) && (
              <span className="block text-[10px] tabular-nums text-muted-foreground">
                {formatNumber(e.live.reduce((n, i) => n + (i.metrics.views || 0), 0))} 播放
              </span>
            )}
          </span>
        </span>
      )}
    </button>
  )

  const edited = editing && entries.find((e) => e.id === editing.item.id)
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">发布日历</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {next
              ? `下一篇：${next.date.slice(5).replace('-', '/')} ${next.time}　${next.title}`
              : '后面还没有排期，从「灵感与选题」拖一个到日历上'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-2 flex gap-1 rounded-xl border border-border bg-card p-1" role="group" aria-label="看日历还是预测">
            {([false, true] as const).map((r) => (
              <button
                key={String(r)}
                type="button"
                aria-pressed={review === r}
                onClick={() => setReview(r)}
                className={cn(
                  'cursor-pointer rounded-lg px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  review === r ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {r ? '预测对答案' : '排期'}
              </button>
            ))}
          </div>
          {!review && <>
          <Button variant="outline" size="icon" title="上个月" onClick={() => onNavigate(project.id, shiftMonth(month, -1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="w-24 text-center text-sm font-semibold tabular-nums">
            {month.slice(0, 4)} 年 {Number(month.slice(5))} 月
          </span>
          <Button variant="outline" size="icon" title="下个月" onClick={() => onNavigate(project.id, shiftMonth(month, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => onNavigate(project.id, today.slice(0, 7))}>
            今天
          </Button>
          </>}
        </div>
      </div>

      {review ? (
        <ForecastReview projectId={project.id} data={forecasts.data} error={forecasts.error} onData={forecasts.setData} onSync={() => onOpenData(project.id, null)} />
      ) : <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {used.length > 0 && (
          <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1" role="group" aria-label="看哪个平台">
            {(['all', ...used] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={current === p}
                onClick={() => setPlatform(p)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  current === p ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {p !== 'all' && <PlatformLogo platform={p} />}
                {p === 'all' ? '全部平台' : assetFolderLabel(p)}
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {historyError
            ? `历史发布读不出来：${historyError}`
            : !analytics
              ? '正在读历史发布'
              : history.length
                ? `已放进 ${history.length - undated} 条平台上的作品${undated ? `，${undated} 条没读到日期` : ''}。`
                : '还没有历史发布，绑定平台并同步后会自动出现在这里。'}
          {hidden > 0 && `另有 ${hidden} 条没写平台，没显示。`}
          {analytics && !historyError && (
            <button type="button" onClick={() => onOpenData(project.id, history.length ? null : 'connector')} className="ml-1 cursor-pointer text-primary hover:underline">
              {history.length ? '去同步最新的' : '去绑定'}
            </button>
          )}
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-500">
          {error}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_240px]">
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <div className="min-w-[760px]">
            <div className="grid grid-cols-7 border-b border-border text-xs text-muted-foreground">
              {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
                <div key={d} className="px-2.5 py-2">
                  周{d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {days.map((day, i) => (
                <div
                  key={day}
                  data-day={day}
                  {...dropProps(day, day)}
                  className={cn(
                    'group min-h-32 space-y-1.5 border-border p-1.5',
                    i % 7 !== 6 && 'border-r',
                    i < days.length - 7 && 'border-b',
                    !day.startsWith(month) && 'bg-muted/30',
                    dropDay === day && 'bg-primary/10',
                  )}
                >
                  <div className="flex h-6 items-center justify-between px-1">
                    <span
                      className={cn(
                        'text-xs tabular-nums',
                        day === today
                          ? 'flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1 font-semibold text-primary-foreground'
                          : day.startsWith(month) && day > today
                            ? 'text-foreground'
                            : 'text-muted-foreground',
                      )}
                    >
                      {day.endsWith('-01') ? `${Number(day.slice(5, 7))}/1` : Number(day.slice(8))}
                    </span>
                    <button
                      onClick={() => add(day)}
                      aria-label={`在 ${day} 新增`}
                      className="cursor-pointer rounded p-0.5 text-muted-foreground opacity-0 hover:text-primary focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {entries.filter((e) => e.date === day).map(chip)}
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside
          {...dropProps('pool', '')}
          className={cn(
            'h-fit rounded-xl border border-border bg-card p-3',
            dropDay === 'pool' && 'border-primary bg-primary/10',
          )}
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">灵感与选题（{pool.length}）</h2>
            <Button variant="ghost" size="icon" title="新增选题" onClick={() => add('')}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">拖到日历上就排进去，拖回来就取消。</p>
          <div className="space-y-1.5">{pool.map(chip)}</div>
        </aside>
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        {(Object.keys(STATUS_LABEL) as ScheduleStatus[]).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={cn('h-2 w-2 rounded-full', DOT[s])} />
            {STATUS_LABEL[s]}
          </span>
        ))}
      </div>

      </>}

      {editing && (
        <ScheduleDialog
          projectId={project.id}
          item={editing.item}
          isNew={editing.isNew}
          published={edited?.status === 'published'}
          hasPost={edited?.hasPost}
          config={edited?.config}
          platforms={edited?.platforms}
          platformTime={edited?.platformTime}
          liveKey={edited?.live.length ? itemKey(edited.live[0]) : null}
          onChange={(schedule) => onScheduleChange(project.id, schedule)}
          onOpenPost={(postId) => onOpenPost(project.id, postId)}
          onOpenData={(key) => onOpenData(project.id, key)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
