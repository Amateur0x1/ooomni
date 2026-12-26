import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Image as ImageIcon, Loader2, PenLine, RefreshCw, ThumbsUp, X } from 'lucide-react'
import { PlatformLogo } from '@/components/PlatformLogo'
import { LineChart } from '@/components/charts'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { EXTRA_METRICS, formatNumber, formatTime, MAIN_METRICS, type AccountAnalytics, type WorkItem } from '@/lib/analytics'
import { assetFolderLabel } from '@/lib/platformAssets'
import type { AnalyticsSyncTaskState } from '@/lib/xhsExtensionBridge'
import { cn } from '@/lib/utils'

export interface PostGroup {
  key: string
  postId: string | null
  title: string
  cover: string
  items: WorkItem[]
}

const itemId = (i: WorkItem) => `${i.platform}:${i.id}`

export function PostDataDialog({
  group,
  analytics,
  posts,
  task,
  syncError,
  onSync,
  onLink,
  onOpenPost,
  onClose,
}: {
  group: PostGroup
  analytics: AccountAnalytics
  posts: { id: string; title: string }[]
  task: AnalyticsSyncTaskState | null
  syncError: string
  onSync: (item: WorkItem) => void
  onLink: (item: WorkItem, postId: string | null) => void
  onOpenPost: (postId: string) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState(itemId(group.items[0]))
  const item = group.items.find((i) => itemId(i) === selected) || group.items[0]
  const running = task?.status === 'running'
  const name = assetFolderLabel(item.platform)
  const trend = (analytics.itemTrends[itemId(item)] || []).flatMap((p) => (p.views == null ? [] : [{ at: p.at, value: p.views }]))
  const extras = EXTRA_METRICS.filter((m) => item.metrics[m.key] != null)

  useEffect(() => {
    const el = ref.current
    if (el && !el.open) el.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-label={group.title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      className="m-auto w-[min(60rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex max-h-[88vh] flex-col">
        <header className="flex flex-wrap items-start gap-4 border-b border-border p-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
            {group.cover ? (
              <img src={group.cover} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
            ) : (
              <ImageIcon className="h-6 w-6 text-muted-foreground/50" />
            )}
          </div>
          <div className="min-w-40 flex-1">
            <h2 className="line-clamp-2 text-lg font-bold leading-snug">{group.title}</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              <PlatformLogo platform={item.platform} className="mr-1.5 inline h-4 w-4 align-[-3px]" />
              {name}
              {item.publishTime && ` · ${item.publishTime.slice(0, 16).replace('T', ' ')} 发布`}
              {item.duration && ` · ${item.duration}`}
            </p>
          </div>
          <Button size="sm" disabled={running} onClick={() => onSync(item)} title={`打开${name}上的这条帖子，读评论和最新数字`}>
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {running ? '同步中' : '一键同步'}
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="关闭" onClick={() => ref.current?.close()}>
            <X className="h-4 w-4" />
          </Button>
        </header>

        <div className="space-y-6 overflow-y-auto p-5">
          {(syncError || task) && (
            <p role="status" className={cn('rounded-lg bg-muted px-3 py-2 text-xs', (syncError || task?.status === 'error') && 'text-primary')}>
              {syncError || task?.message}
            </p>
          )}

          {group.items.length > 1 && (
            <div className="flex flex-wrap gap-1" role="group" aria-label="选平台">
              {group.items.map((i) => (
                <button
                  key={itemId(i)}
                  type="button"
                  aria-pressed={i === item}
                  onClick={() => setSelected(itemId(i))}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    i === item ? 'bg-accent font-medium' : 'text-muted-foreground hover:bg-accent/60',
                  )}
                >
                  <PlatformLogo platform={i.platform} />
                  {assetFolderLabel(i.platform)}
                  <span className="tabular-nums text-muted-foreground">{formatNumber(i.metrics.views)}</span>
                </button>
              ))}
            </div>
          )}

          <dl className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {MAIN_METRICS.map((m) => (
              <div key={m.key} className="rounded-xl border border-border px-3 py-2.5">
                <dt className="text-[11px] text-muted-foreground">{m.label}</dt>
                <dd className="mt-0.5 text-lg font-semibold">{formatNumber(item.metrics[m.key])}</dd>
              </div>
            ))}
          </dl>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <section>
              <h3 className="mb-2 text-sm font-semibold">播放变化</h3>
              <LineChart points={trend} label="播放" height={170} />
            </section>
            <section>
              <h3 className="mb-2 text-sm font-semibold">细分数据</h3>
              {extras.length === 0 ? (
                <p className="text-xs text-muted-foreground">{name}没有给更细的数字。</p>
              ) : (
                <dl className="divide-y divide-border text-xs">
                  {extras.map((m) => (
                    <div key={m.key} className="flex justify-between py-2">
                      <dt className="text-muted-foreground">{m.label}</dt>
                      <dd className="font-medium tabular-nums">
                        {formatNumber(item.metrics[m.key])}
                        {m.unit}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          </div>

          <section>
            <h3 className="mb-2 text-sm font-semibold">
              评论
              {item.comments && <span className="ml-2 text-xs font-normal text-muted-foreground">读到 {item.comments.length} 条 · {formatTime(item.commentsAt || '')}</span>}
            </h3>
            {item.platform === 'wechat' ? (
              <p className="text-xs text-muted-foreground">公众号的留言在后台里，暂时抓不了。</p>
            ) : !item.comments ? (
              <p className="text-xs text-muted-foreground">还没抓过。点右上角「一键同步」，会打开这条帖子并读取评论。</p>
            ) : item.comments.length === 0 ? (
              <p className="text-xs text-muted-foreground">这条还没有评论。</p>
            ) : (
              <ul className="divide-y divide-border">
                {item.comments.map((c, i) => (
                  <li key={i} className="flex gap-3 py-3 text-sm">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs">{c.author.replace(/^@/, '').slice(0, 1) || '?'}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-muted-foreground">
                        {c.author}
                        {c.time && ` · ${/^\d{4}-.*T/.test(c.time) ? formatTime(c.time) : c.time}`}
                      </div>
                      <p className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed">{c.text}</p>
                    </div>
                    {c.likes != null && c.likes > 0 && (
                      <span className="inline-flex h-fit items-center gap-1 text-xs tabular-nums text-muted-foreground">
                        <ThumbsUp className="h-3 w-3" aria-label="赞" />
                        {formatNumber(c.likes)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <footer className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3 text-xs text-muted-foreground">
          <label className="flex items-center gap-2">
            对应作品
            <Select
              label="对应作品"
              value={item.postId || ''}
              options={[{ value: '', label: '没有对应' }, ...posts.map((p) => ({ value: p.id, label: p.title.startsWith(p.id) ? p.title : `${p.id} ${p.title}` }))]}
              onChange={(id) => onLink(item, id || null)}
              className="h-8 w-56 px-2.5 text-xs"
            />
          </label>
          <span className="flex-1" />
          {item.postId && (
            <Button variant="ghost" size="sm" onClick={() => onOpenPost(item.postId as string)}>
              <PenLine className="h-3.5 w-3.5" />
              去创作页
            </Button>
          )}
          {item.url && (
            <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-primary">
              <ExternalLink className="h-3.5 w-3.5" />
              看原帖
            </a>
          )}
        </footer>
      </div>
    </dialog>
  )
}
