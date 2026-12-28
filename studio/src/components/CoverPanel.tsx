import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Maximize2, MessageSquare, Plus, Trash2, Type } from 'lucide-react'
import { PlatformLogo } from '@/components/PlatformLogo'
import { PLATFORM_LIMITS } from '@/components/PublishConfigPanel'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { isUnsaved, useUnsaved } from '@/lib/live'
import { isSameAsset, PLATFORMS } from '@/lib/platformAssets'
import type { PostPublishConfig } from '@/lib/publishConfig'
import type { PublishPlatform } from '@/lib/xhsExtensionBridge'
import { cn } from '@/lib/utils'

interface Title { text: string; why: string; note: string }
interface Cover { path: string; name: string; url: string; size: number; note: string; copies: string[] }
interface Data { titles: { items: Title[]; version: string }; covers: Cover[]; config: PostPublishConfig; ask: string }
interface Slot { platform: PublishPlatform; landscape?: boolean }

const FOLDED = 'ooomni:cover-folded' // 收起来以后，换一条作品也还是收着
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
// 每种比例能放到哪些平台
const SHAPES: { name: string; ratio: number; slots: Slot[] }[] = [
  { name: '3:4', ratio: 3 / 4, slots: [{ platform: 'xhs' }, { platform: 'douyin' }] },
  { name: '4:3', ratio: 4 / 3, slots: [{ platform: 'douyin', landscape: true }, { platform: 'bilibili', landscape: true }] },
  { name: '16:9', ratio: 16 / 9, slots: [{ platform: 'bilibili' }, { platform: 'youtube' }, { platform: 'x' }] },
  { name: '9:16', ratio: 9 / 16, slots: [{ platform: 'instagram' }] },
  { name: '2.35:1', ratio: 2.35, slots: [{ platform: 'wechat' }] },
]

function NoteInput({ value, label, onSave }: { value: string; label: string; onSave: (note: string) => void }) {
  const [text, setText] = useState(value)
  return (
    <input
      autoFocus={!value}
      value={text}
      aria-label={label}
      placeholder="想让 AI 怎么改？"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text.trim() !== value && onSave(text.trim())}
      onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
      className={cn('w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs', FOCUS)}
    />
  )
}

/** 创作专区里定标题和封面：放在一起看，点平台图标就用上 */
export function CoverPanel({ projectId, postId, account, onConfig, onOpenImage }: {
  projectId: string
  postId: string
  account: { name: string; iconUrl: string | null }
  onConfig: (config: PostPublishConfig) => void
  onOpenImage: (url: string) => void
}) {
  const [data, setData] = useState<Data | null>(null)
  const [items, setItems] = useState<Title[]>([])
  const [error, setError] = useState('')
  const [title, setTitle] = useState(0)
  const [cover, setCover] = useState('')
  const [shapes, setShapes] = useState<Record<string, number>>({})
  const [noting, setNoting] = useState('')
  const [copied, setCopied] = useState(false)
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLDED) === '1')
  const queue = useRef(Promise.resolve())
  const latest = useRef('') // 标题文件的版本，排队保存时要用最新的
  const dirty = Boolean(data) && JSON.stringify(items) !== JSON.stringify(data!.titles.items)
  useUnsaved(`titles:${projectId}/${postId}`, dirty)
  const editing = useRef(false)
  editing.current = dirty

  const take = (d: Data) => {
    latest.current = d.titles.version
    setData(d)
  }
  const load = async (force = false) => {
    const r = await fetch(`/api/cover?${new URLSearchParams({ projectId, postId })}`, { cache: 'no-store' })
    const d = await r.json().catch(() => ({}))
    if (!r.ok || !d.titles) throw new Error(d.error || '后台没有这个功能，请重启 Studio 再试')
    if (editing.current && !force) return // 正在打字，不要换掉
    take(d)
    setItems(d.titles.items)
  }
  useEffect(() => {
    const refresh = () => void load().catch((e) => setError(e instanceof Error ? e.message : String(e)))
    refresh()
    window.addEventListener('studio:refresh', refresh)
    return () => window.removeEventListener('studio:refresh', refresh)
  }, [projectId, postId])

  // 一个一个来，前一个存好了再存下一个
  const send = (make: () => Record<string, unknown>) => {
    queue.current = queue.current.then(async () => {
      try {
        const r = await fetch('/api/cover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, postId, ...make() }) })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || '没有存上')
        take(d)
        setError('')
        if (make().use) onConfig(d.config)
      } catch (e) {
        await load(true).catch(() => {})
        setError(e instanceof Error ? e.message : String(e))
      }
    })
  }
  const saveTitles = (next: Title[]) => {
    const kept = next.map((i) => ({ ...i, text: i.text.replace(/\s+/g, ' ').trim() })).filter((i) => i.text)
    setItems(kept)
    if (JSON.stringify(kept) !== JSON.stringify(data?.titles.items)) send(() => ({ items: kept, version: latest.current }))
  }
  const use = (body: Record<string, unknown>) => {
    if (isUnsaved(`${projectId}/${postId}`)) return setError('平台页里有没保存的修改，先去保存，再回来选')
    send(() => ({ use: body }))
  }

  if (!data) return error ? <Card role="alert" className="p-5 text-sm text-muted-foreground">标题和封面：{error}</Card> : null

  const shapeOf = (c: Cover) => SHAPES.find((s) => shapes[c.path] && Math.abs(shapes[c.path] / s.ratio - 1) < 0.03)
  const shownCover = data.covers.find((c) => c.path === cover) || data.covers.find((c) => shapes[c.path] < 1) || data.covers[0]
  const shownTitle = items[Math.min(title, items.length - 1)]?.text || ''
  const notes = [...data.titles.items, ...data.covers].filter((x) => x.note).length

  const platformButton = (p: PublishPlatform, on: boolean, label: string, blocked: string, onClick: () => void) => (
    <button
      key={p}
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={blocked || label}
      disabled={Boolean(blocked)}
      onClick={() => !on && onClick()}
      className={cn('relative rounded-md p-0.5 transition-opacity enabled:cursor-pointer disabled:cursor-not-allowed', on ? 'opacity-100' : 'opacity-30 enabled:hover:opacity-80', FOCUS)}
    >
      <PlatformLogo platform={p} className="h-5 w-5" />
      {on && <Check className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-primary p-px text-primary-foreground" strokeWidth={4} />}
    </button>
  )

  return (
    <Card className="overflow-hidden">
      <header className={cn('flex flex-wrap items-center gap-2 px-5', folded ? 'py-2.5' : 'border-b border-border py-3')}>
        <h2 className="flex flex-1 items-center gap-2 text-sm font-semibold">
          <Type className="h-4 w-4 text-primary" />
          标题和封面
        </h2>
        {!folded && <Button
          size="sm"
          variant={notes ? 'default' : 'outline'}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(data.ask)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            } catch {
              setError('没有复制成功，请再点一次')
            }
          }}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? '已复制，去发给 AI' : notes ? `复制给 AI 改（${notes} 处）` : '复制给 AI，让它想'}
        </Button>}
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={!folded}
          onClick={() => {
            localStorage.setItem(FOLDED, folded ? '' : '1')
            setFolded(!folded)
          }}
        >
          {folded ? '展开' : '收起'}
        </Button>
      </header>

      <div className={cn('space-y-6 p-5', folded && 'hidden')}>
        {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex flex-col gap-6 sm:flex-row">
          <div className="min-w-0 flex-1">
            <p className="mb-2 text-xs text-muted-foreground">点平台图标，那个平台就用这个标题。</p>
            <ul className="space-y-1">
              {items.map((t, i) => {
                const change = (patch: Partial<Title>) => items.map((x, n) => (n === i ? { ...x, ...patch } : x))
                const length = [...t.text].length
                return (
                  <li key={i} className={cn('rounded-xl border px-3 py-2.5', t.text === shownTitle ? 'border-border bg-muted/40' : 'border-transparent')}>
                    <div className="flex items-center gap-2">
                      <input
                        value={t.text}
                        autoFocus={!t.text}
                        aria-label={`标题 ${i + 1}`}
                        placeholder="写一个标题"
                        onFocus={() => setTitle(i)}
                        onChange={(e) => setItems(change({ text: e.target.value }))}
                        onBlur={() => saveTitles(items)}
                        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
                        className={cn('min-w-0 flex-1 rounded bg-transparent text-sm font-medium', FOCUS)}
                      />
                      <span className={cn('shrink-0 text-[11px] tabular-nums', length > PLATFORM_LIMITS.xhs.maxTitle ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground')} title="小红书最多 20 字">{length} 字</span>
                    </div>
                    {t.why && <p className="mt-0.5 text-xs text-muted-foreground">{t.why}</p>}
                    <div className="mt-1.5 flex items-center gap-1">
                      {PLATFORMS.map((p) => {
                        const limit = PLATFORM_LIMITS[p]
                        return platformButton(p, Boolean(t.text) && data.config[p]?.title === t.text, `${limit.name}用这个标题`, !t.text ? '先写标题' : t.text.length > limit.maxTitle ? `${limit.name}最多 ${limit.maxTitle} 字` : '', () => use({ platform: p, title: t.text }))
                      })}
                      <span className="flex-1" />
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" title="让 AI 改" aria-label={`让 AI 改标题 ${i + 1}`} onClick={() => setNoting(noting === `t${i}` ? '' : `t${i}`)}>
                        <MessageSquare className={cn('h-3.5 w-3.5', t.note && 'text-primary')} />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" title="删掉" aria-label={`删掉标题 ${i + 1}`} onClick={() => { setNoting(''); saveTitles(items.filter((_, n) => n !== i)) }}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    {(t.note || noting === `t${i}`) && <div className="mt-2"><NoteInput key={t.note} value={t.note} label={`标题 ${i + 1} 要怎么改`} onSave={(note) => { setNoting(''); saveTitles(change({ note })) }} /></div>}
                  </li>
                )
              })}
            </ul>
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => { setTitle(items.length); setItems([...items, { text: '', why: '', note: '' }]) }}>
              <Plus className="h-3.5 w-3.5" />加一个标题
            </Button>
          </div>

          <figure className="w-44 shrink-0 self-center sm:self-start">
            <figcaption className="mb-2 text-xs text-muted-foreground">手机上刷到大概这么大</figcaption>
            <div className="overflow-hidden rounded-lg border border-border bg-background">
              {shownCover ? <img src={shownCover.url} alt="封面预览" className="w-full" /> : <div className="flex aspect-[3/4] items-center justify-center bg-muted/50 text-xs text-muted-foreground">还没有封面</div>}
              <p className="line-clamp-2 px-2.5 pt-2 text-[13px] font-medium leading-snug">{shownTitle || '还没有标题'}</p>
              <p className="flex items-center gap-1.5 px-2.5 pb-2.5 pt-1.5 text-[11px] text-muted-foreground">
                {account.iconUrl && <img src={account.iconUrl} alt="" className="h-4 w-4 rounded-full object-cover" />}
                <span className="truncate">{account.name}</span>
              </p>
            </div>
          </figure>
        </div>

        {data.covers.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">封面放进这条作品的 raw/cover/ 文件夹，就会出现在这里。</p>
        ) : (
          <ul className="flex flex-wrap gap-4">
            {data.covers.map((c) => {
              const shape = shapeOf(c)
              const on = c.path === shownCover?.path
              return (
                <li key={c.path} className="flex max-w-full flex-col gap-2">
                  <div className="relative w-fit max-w-full">
                    <button type="button" aria-pressed={on} aria-label={`看 ${c.name} 配标题的样子`} onClick={() => setCover(c.path)} className={cn('block cursor-pointer overflow-hidden rounded-xl border-2', on ? 'border-primary' : 'border-transparent hover:border-border', FOCUS)}>
                      <img
                        src={c.url}
                        alt=""
                        onLoad={(e) => {
                          const { naturalWidth: w, naturalHeight: h } = e.currentTarget
                          setShapes((s) => ({ ...s, [c.path]: w / h }))
                        }}
                        className="h-52 max-w-full object-contain"
                      />
                    </button>
                    <button type="button" title="看大图" aria-label={`看大图 ${c.name}`} onClick={() => onOpenImage(c.url)} className={cn('absolute right-2 top-2 cursor-pointer rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80', FOCUS)}>
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="mr-1 text-xs tabular-nums text-muted-foreground" title={c.path}>{shape?.name || '比例对不上平台'}</span>
                    {shape?.slots.map(({ platform, landscape }) => {
                      const now = data.config[platform]?.[landscape ? 'coverUrlLandscape' : 'coverUrl']
                      return platformButton(platform, c.copies.some((u) => isSameAsset(u, now)), `${PLATFORM_LIMITS[platform].name}${landscape ? '横版' : ''}用这张`, '', () => use({ platform, landscape, cover: c.path }))
                    })}
                    <span className="flex-1" />
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground" title="让 AI 改" aria-label={`让 AI 改 ${c.name}`} onClick={() => setNoting(noting === c.path ? '' : c.path)}>
                      <MessageSquare className={cn('h-3.5 w-3.5', c.note && 'text-primary')} />
                    </Button>
                  </div>
                  {(c.note || noting === c.path) && <NoteInput key={c.note} value={c.note} label={`${c.name} 要怎么改`} onSave={(note) => { setNoting(''); send(() => ({ cover: c.path, note })) }} />}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Card>
  )
}
