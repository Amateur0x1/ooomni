import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Contrast,
  Copy,
  Eye,
  Image as ImageIcon,
  Maximize2,
  MessageSquare,
  Plus,
  Smartphone,
  Trash2,
  Type,
} from 'lucide-react'
import { PlatformLogo } from '@/components/PlatformLogo'
import { PLATFORM_LIMITS } from '@/components/PublishConfigPanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { isUnsaved, useUnsaved } from '@/lib/live'
import { analyzeImageLuminance, type LuminanceStats } from '@/lib/luminance'
import { isSameAsset, PLATFORMS } from '@/lib/platformAssets'
import type { PostPublishConfig } from '@/lib/publishConfig'
import type { PublishPlatform } from '@/lib/xhsExtensionBridge'
import { cn } from '@/lib/utils'

interface Title { text: string; why: string; note: string }
interface Cover { path: string; name: string; url: string; size: number; shape: string; note: string; copies: string[] }
interface CoverSet { name: string; covers: string[] }
interface Data { titles: { items: Title[]; version: string }; covers: Cover[]; sets: CoverSet[]; platforms: PublishPlatform[]; config: PostPublishConfig; ask: string }
interface Slot { platform: PublishPlatform; landscape?: boolean }

type PreviewMode = 'color' | 'grayscale' | 'zones'
type PreviewSize = 'normal' | 'feed'

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
// 每种比例能放到哪些平台
const SHAPES: { name: string; slots: Slot[] }[] = [
  { name: '3:4', slots: [{ platform: 'xhs' }, { platform: 'douyin' }] },
  { name: '4:3', slots: [{ platform: 'douyin', landscape: true }, { platform: 'bilibili', landscape: true }] },
  { name: '16:9', slots: [{ platform: 'bilibili' }, { platform: 'youtube' }, { platform: 'x' }] },
  { name: '9:16', slots: [{ platform: 'instagram' }] },
  { name: '2.35:1', slots: [{ platform: 'wechat' }] },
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

/** 创作专区里定标题和封面：左「标题池 + 封面池」，右「当前搭配预览（支持小图信息流 + 明度/灰度分析）」 */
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
  const [titleIdx, setTitleIdx] = useState(0)
  const [cover, setCover] = useState('')
  const [noting, setNoting] = useState('')
  const [copied, setCopied] = useState(false)
  const [previewSize, setPreviewSize] = useState<PreviewSize>('normal')
  const [previewMode, setPreviewMode] = useState<PreviewMode>('color')
  const [luma, setLuma] = useState<{ url: string; stats: LuminanceStats } | null>(null)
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
    if (!r.ok || !d.titles || !d.sets) throw new Error(d.error || '后台没有这个功能，请重启 Studio 再试')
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

  const usedAt = (c: Cover, { platform, landscape }: Slot) => {
    const now = data?.config[platform]?.[landscape ? 'coverUrlLandscape' : 'coverUrl']
    return c.copies.some((u) => isSameAsset(u, now))
  }
  // 没点过就看正在用的那张，竖的优先
  const shownCover = data
    ? data.covers.find((c) => c.path === cover)
      || data.covers.find((c) => c.shape === '3:4' && PLATFORMS.some((platform) => usedAt(c, { platform })))
      || data.covers.find((c) => c.shape === '3:4')
      || data.covers[0]
    : undefined

  // 对当前选中的封面做实时明度与灰度分析
  useEffect(() => {
    const url = shownCover?.url
    if (!url) {
      setLuma(null)
      return
    }
    let alive = true
    analyzeImageLuminance(url)
      .then((stats) => alive && setLuma({ url, stats }))
      .catch(() => alive && setLuma(null))
    return () => {
      alive = false
    }
  }, [shownCover?.url])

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
  const use = (body: Record<string, unknown> | Record<string, unknown>[]) => {
    if (isUnsaved(`${projectId}/${postId}`)) return setError('平台页里有没保存的修改，先去保存，再回来选')
    send(() => ({ use: body }))
  }

  if (!data) return error ? <Card role="alert" className="p-5 text-sm text-muted-foreground">标题和封面：{error}</Card> : null

  const sets = data.sets.map((s) => ({ name: s.name, covers: s.covers.flatMap((p) => data.covers.find((c) => c.path === p) || []) }))
  // 做了几个比例的排前面，只有一个比例的多半还是草稿
  const pool = sets.filter((s) => s.covers.some((c) => c.shape)).sort((a, b) => Number(b.covers.length > 1) - Number(a.covers.length > 1))
  const odd = sets.filter((s) => !s.covers.some((c) => c.shape)).flatMap((s) => s.covers)
  const shownSet = sets.find((s) => s.covers.some((c) => c.path === shownCover?.path))
  // 要发的平台：账号绑了的，加上这条作品已经写了东西的
  const wanted = PLATFORMS.filter((p) => data.platforms.includes(p) || data.config[p]?.title || data.config[p]?.coverUrl)
  const slotsOf = (shape: string) => SHAPES.find((s) => s.name === shape)?.slots || []
  const slotName = ({ platform, landscape }: Slot) => `${PLATFORM_LIMITS[platform].name}${landscape ? '横版' : ''}`
  const activeTitleIdx = items.length > 0 ? Math.min(titleIdx, items.length - 1) : -1
  const shownTitle = activeTitleIdx >= 0 ? items[activeTitleIdx]?.text || '' : ''
  const notes = [...data.titles.items, ...data.covers].filter((x) => x.note).length

  const activeLuma = shownCover && luma?.url === shownCover.url ? luma.stats : null
  const previewImgSrc =
    !shownCover
      ? ''
      : previewMode === 'zones' && activeLuma
        ? activeLuma.zonesUrl
        : shownCover.url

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

  const picture = (c: Cover) => {
    const on = c.path === shownCover?.path
    return (
      <div key={c.path} className="space-y-1.5">
        <div className="group relative w-fit">
          <button
            type="button"
            aria-pressed={on}
            aria-label={`看 ${c.name} 配标题的样子`}
            title={c.path}
            onClick={() => setCover(c.path)}
            className={cn('block cursor-pointer overflow-hidden rounded-lg border-2 bg-muted/40', on ? 'border-primary' : 'border-transparent hover:border-border', FOCUS)}
          >
            <img src={c.url} alt="" loading="lazy" className="h-32 w-auto max-w-full object-contain" />
          </button>
          <button
            type="button"
            title="看大图"
            aria-label={`看大图 ${c.name}`}
            onClick={() => onOpenImage(c.url)}
            className={cn('absolute right-1.5 top-1.5 cursor-pointer rounded-md bg-black/60 p-1 text-white opacity-0 hover:bg-black/80 focus-visible:opacity-100 group-hover:opacity-100', FOCUS)}
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <span className={cn('mr-0.5 text-[11px] font-medium tabular-nums', on ? 'text-primary' : 'text-muted-foreground')}>{c.shape || '其他'}</span>
          {slotsOf(c.shape).map((slot) =>
            platformButton(slot.platform, usedAt(c, slot), `${slotName(slot)}用这张`, '', () => use({ ...slot, cover: c.path })),
          )}
        </div>
      </div>
    )
  }

  const coverSet = ({ name, covers }: { name: string; covers: Cover[] }) => {
    const main = covers[0]
    const picked = covers.find((c) => c.path === shownCover?.path)
    const target = picked || main // 改的话写给选中的那个比例
    const fits = covers.flatMap((c) => slotsOf(c.shape).filter((s) => wanted.includes(s.platform)).map((slot) => ({ c, slot })))
    const done = fits.length > 0 && fits.every(({ c, slot }) => usedAt(c, slot))
    const missing = SHAPES.filter((s) => !covers.some((c) => c.shape === s.name) && s.slots.some((slot) => wanted.includes(slot.platform)))
    const fill = `补上 ${missing.map((s) => s.name).join('、')}，和这张是同一个画面`
    const noted = covers.filter((c) => c.note)
    return (
      <li key={main.path} className={cn('max-w-full space-y-2.5 rounded-xl border p-3 transition-colors', covers.length > 1 && 'w-full', picked ? 'border-primary/60 bg-primary/5' : 'border-border/60 bg-muted/15')}>
        <div className="flex items-center gap-1">
          <span className={cn('truncate text-xs font-medium', covers.length === 1 && 'max-w-16')} title={name}>{name}</span>
          <span className="flex-1" />
          {covers.length > 1 && fits.length > 0 && (
            <Button size="sm" variant={done ? 'ghost' : 'outline'} disabled={done} className="h-7 px-2 text-xs" onClick={() => use(fits.map(({ c, slot }) => ({ ...slot, cover: c.path })))}>
              {done && <Check className="h-3.5 w-3.5" />}
              {done ? '各平台都在用' : '各平台都用这套'}
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground"
            title={`让 AI 改 ${target.shape}`}
            aria-label={`让 AI 改 ${target.name}`}
            onClick={() => setNoting(noting === target.path ? '' : target.path)}
          >
            <MessageSquare className={cn('h-3.5 w-3.5', noted.length > 0 && 'text-primary')} />
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-3">{covers.map(picture)}</div>
        {picked && missing.length > 0 && (
          <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground', covers.length === 1 && 'max-w-32')}>
            {missing.map((s) => (
              <span key={s.name} className="inline-flex items-center gap-1 rounded-md border border-dashed border-border px-1.5 py-0.5 tabular-nums">
                缺 {s.name}
                {s.slots.filter((slot) => wanted.includes(slot.platform)).map((slot) => <PlatformLogo key={slot.platform} platform={slot.platform} className="h-3.5 w-3.5 opacity-60" />)}
              </span>
            ))}
            {!main.note.includes(fill) && (
              <button type="button" onClick={() => send(() => ({ cover: main.path, note: [main.note, fill].filter(Boolean).join('；') }))} className={cn('cursor-pointer rounded font-medium text-primary hover:underline', FOCUS)}>
                让 AI 补齐
              </button>
            )}
          </div>
        )}
        {covers.filter((c) => c.note || noting === c.path).map((c) => (
          <div key={c.path} className="flex items-center gap-2">
            {covers.length > 1 && <span className="w-9 shrink-0 text-[11px] tabular-nums text-muted-foreground">{c.shape}</span>}
            <NoteInput
              key={c.note}
              value={c.note}
              label={`${c.name} 要怎么改`}
              onSave={(note) => {
                setNoting('')
                send(() => ({ cover: c.path, note }))
              }}
            />
          </div>
        ))}
      </li>
    )
  }

  return (
    <Card className="overflow-hidden">
      <header className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
        <h2 className="flex flex-1 items-center gap-2 text-sm font-semibold">
          <Type className="h-4 w-4 text-primary" />
          标题和封面
        </h2>
        <Button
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
        </Button>
      </header>

      <div className="p-5">
        {error && <p role="alert" className="mb-4 text-xs text-red-600 dark:text-red-400">{error}</p>}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* 左侧：标题池 + 封面池 */}
          <div className="space-y-6 lg:col-span-7">
            {/* 1. 标题池 */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-semibold text-foreground">标题池</h3>
                  <Badge variant="secondary" className="text-[10px] tabular-nums">
                    {items.length} 条
                  </Badge>
                  {activeTitleIdx >= 0 && (
                    <span className="text-[11px] text-primary">当前选中第 {activeTitleIdx + 1} 条</span>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    setTitleIdx(items.length)
                    setItems([...items, { text: '', why: '', note: '' }])
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  加一个标题
                </Button>
              </div>

              {items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                  暂无候选标题，点右上角「加一个标题」或复制给 AI 生成。
                </div>
              ) : (
                <ul className="space-y-2">
                  {items.map((t, i) => {
                    const change = (patch: Partial<Title>) => items.map((x, n) => (n === i ? { ...x, ...patch } : x))
                    const length = [...t.text].length
                    const selected = i === activeTitleIdx
                    return (
                      <li
                        key={i}
                        onClick={() => setTitleIdx(i)}
                        className={cn(
                          'cursor-pointer rounded-xl border px-3 py-2.5 transition-colors',
                          selected
                            ? 'border-primary/60 bg-primary/5'
                            : 'border-border/60 bg-muted/15 hover:border-border',
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold tabular-nums',
                              selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                            )}
                          >
                            {i + 1}
                          </span>
                          <input
                            value={t.text}
                            autoFocus={!t.text}
                            aria-label={`标题 ${i + 1}`}
                            placeholder="写一个标题"
                            onFocus={() => setTitleIdx(i)}
                            onChange={(e) => setItems(change({ text: e.target.value }))}
                            onBlur={() => saveTitles(items)}
                            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
                            className={cn('min-w-0 flex-1 rounded bg-transparent text-sm font-medium', FOCUS)}
                          />
                          {selected && (
                            <Badge variant="outline" className="shrink-0 border-primary/40 text-[10px] text-primary">
                              选中
                            </Badge>
                          )}
                          <span
                            className={cn(
                              'shrink-0 text-[11px] tabular-nums',
                              length > PLATFORM_LIMITS.xhs.maxTitle ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground',
                            )}
                            title="小红书最多 20 字"
                          >
                            {length} 字
                          </span>
                        </div>
                        {t.why && <p className="mt-1 pl-7 text-xs text-muted-foreground">{t.why}</p>}
                        <div className="mt-2 flex items-center gap-1 pl-7">
                          {PLATFORMS.map((p) => {
                            const limit = PLATFORM_LIMITS[p]
                            return platformButton(
                              p,
                              Boolean(t.text) && data.config[p]?.title === t.text,
                              `${limit.name}用这个标题`,
                              !t.text ? '先写标题' : t.text.length > limit.maxTitle ? `${limit.name}最多 ${limit.maxTitle} 字` : '',
                              () => use({ platform: p, title: t.text }),
                            )
                          })}
                          <span className="flex-1" />
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground"
                            title="让 AI 改"
                            aria-label={`让 AI 改标题 ${i + 1}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setNoting(noting === `t${i}` ? '' : `t${i}`)
                            }}
                          >
                            <MessageSquare className={cn('h-3.5 w-3.5', t.note && 'text-primary')} />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground"
                            title="删掉"
                            aria-label={`删掉标题 ${i + 1}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setNoting('')
                              saveTitles(items.filter((_, n) => n !== i))
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        {(t.note || noting === `t${i}`) && (
                          <div className="mt-2 pl-7" onClick={(e) => e.stopPropagation()}>
                            <NoteInput
                              key={t.note}
                              value={t.note}
                              label={`标题 ${i + 1} 要怎么改`}
                              onSave={(note) => {
                                setNoting('')
                                saveTitles(change({ note }))
                              }}
                            />
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            {/* 2. 封面池：一张封面一行，几个比例并排 */}
            <section className="space-y-2.5 border-t border-border/60 pt-5">
              <div className="flex items-center gap-2">
                <ImageIcon className="h-3.5 w-3.5 text-primary" />
                <h3 className="text-xs font-semibold text-foreground">封面池</h3>
                <Badge variant="secondary" className="text-[10px] tabular-nums">{pool.length} 张封面</Badge>
                <span className="truncate text-[11px] text-muted-foreground">同一张封面的几个比例放在一起</span>
              </div>

              {data.covers.length === 0 && (
                <p className="rounded-xl border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                  暂无封面，将封面图放入作品目录后会自动显示在这里。
                </p>
              )}

              {pool.length > 0 && <ul className="flex flex-wrap gap-3">{pool.map(coverSet)}</ul>}

              {odd.length > 0 && (
                <details className="text-xs text-muted-foreground">
                  <summary className={cn('w-fit cursor-pointer rounded', FOCUS)}>另有 {odd.length} 张图的比例不适合当封面</summary>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {odd.map((c) => (
                      <button key={c.path} type="button" title={c.name} aria-label={`看大图 ${c.name}`} onClick={() => onOpenImage(c.url)} className={cn('cursor-pointer overflow-hidden rounded-md border border-border', FOCUS)}>
                        <img src={c.url} alt="" loading="lazy" className="h-14 w-auto" />
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </section>
          </div>

          {/* 右侧：当前搭配预览 + 小图信息流 + 明度与灰度分析 */}
          <aside className="space-y-4 lg:col-span-5">
            <div className="space-y-3 rounded-2xl border border-border bg-muted/20 p-4">
              {/* 顶部控制栏：尺寸切换 & 视图模式 */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPreviewSize('normal')}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-medium',
                      previewSize === 'normal' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Eye className="h-3 w-3" />
                    常规预览
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewSize('feed')}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-medium',
                      previewSize === 'feed' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Smartphone className="h-3 w-3" />
                    小图信息流
                  </button>
                </div>

                <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px]">
                  {(
                    [
                      ['color', '原图'],
                      ['grayscale', '灰度'],
                      ['zones', '明度分区'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPreviewMode(mode)}
                      className={cn(
                        'cursor-pointer rounded-md px-2 py-1 font-medium',
                        previewMode === mode ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 当前选中搭配说明 */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                <span>当前搭配：</span>
                <Badge variant="outline" className="text-[10px]">
                  {activeTitleIdx >= 0 ? `标题 #${activeTitleIdx + 1}` : '未选标题'}
                </Badge>
                <span>+</span>
                <Badge variant="outline" className="max-w-[160px] truncate text-[10px]">
                  {shownCover ? `${shownSet?.name || '封面'} ${shownCover.shape}` : '未选封面'}
                </Badge>
              </div>

              {/* 预览区：常规 vs 小图信息流 */}
              {previewSize === 'normal' ? (
                <figure className="mx-auto w-56">
                  <div className="overflow-hidden rounded-xl border border-border bg-background shadow-sm">
                    {shownCover ? (
                      <img
                        src={previewImgSrc}
                        alt="封面预览"
                        className={cn('w-full', previewMode === 'grayscale' && 'grayscale')}
                      />
                    ) : (
                      <div className="flex aspect-[3/4] items-center justify-center bg-muted/50 text-xs text-muted-foreground">
                        还没有封面
                      </div>
                    )}
                    <p className="line-clamp-2 px-2.5 pt-2 text-[13px] font-medium leading-snug">
                      {shownTitle || '还没有标题'}
                    </p>
                    <p className="flex items-center gap-1.5 px-2.5 pb-2.5 pt-1.5 text-[11px] text-muted-foreground">
                      {account.iconUrl && <img src={account.iconUrl} alt="" className="h-4 w-4 rounded-full object-cover" />}
                      <span className="truncate">{account.name}</span>
                    </p>
                  </div>
                </figure>
              ) : (
                /* 小图信息流：双列手机瀑布流真实尺寸对比 */
                <div className="mx-auto max-w-[320px] rounded-2xl border border-border bg-background/90 p-2.5">
                  <p className="mb-2 text-center text-[10px] text-muted-foreground">手机双列信息流小图效果（~145px 宽）</p>
                  <div className="grid grid-cols-2 items-start gap-2">
                    <div className="overflow-hidden rounded-lg border border-primary/50 bg-card shadow-xs">
                      {shownCover ? (
                        <img
                          src={previewImgSrc}
                          alt="小图封面预览"
                          className={cn('w-full', previewMode === 'grayscale' && 'grayscale')}
                        />
                      ) : (
                        <div className="flex aspect-[3/4] items-center justify-center bg-muted/50 text-[10px] text-muted-foreground">
                          暂无封面
                        </div>
                      )}
                      <p className="line-clamp-2 px-1.5 pt-1.5 text-[11px] font-medium leading-tight">
                        {shownTitle || '还没有标题'}
                      </p>
                      <p className="flex items-center gap-1 px-1.5 pb-1.5 pt-1 text-[9px] text-muted-foreground">
                        {account.iconUrl && <img src={account.iconUrl} alt="" className="h-3 w-3 rounded-full object-cover" />}
                        <span className="truncate">{account.name}</span>
                      </p>
                    </div>
                    <div className="space-y-2 opacity-45">
                      <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
                        <div className="aspect-[3/4] bg-muted/60" />
                        <div className="space-y-1 p-1.5">
                          <div className="h-2.5 w-4/5 rounded bg-muted" />
                          <div className="h-2 w-2/5 rounded bg-muted/80" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 明度与灰度分析面板 */}
              {shownCover && (
                <div className="space-y-2.5 border-t border-border/60 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <Contrast className="h-3.5 w-3.5 text-primary" />
                      明度与灰度分析
                    </span>
                    {activeLuma && (
                      <div className="flex items-center gap-1">
                        <Badge variant="secondary" className="text-[10px]">
                          基调：{activeLuma.tone}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px]',
                            activeLuma.contrastLevel === '偏平'
                              ? 'border-amber-500/40 text-amber-400'
                              : activeLuma.contrastLevel === '强烈'
                                ? 'border-emerald-500/40 text-emerald-400'
                                : '',
                          )}
                        >
                          对比：{activeLuma.contrastLevel}
                        </Badge>
                      </div>
                    )}
                  </div>

                  {activeLuma ? (
                    <>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-lg border border-border bg-background px-2.5 py-2">
                          <div className="text-[10px] text-muted-foreground">平均明度</div>
                          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">{activeLuma.mean}%</div>
                        </div>
                        <div className="rounded-lg border border-border bg-background px-2.5 py-2">
                          <div className="text-[10px] text-muted-foreground">明暗跨度 (P90-P10)</div>
                          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">{activeLuma.contrast}%</div>
                        </div>
                      </div>

                      {/* 暗部 / 中间调 / 亮部三段分布条 */}
                      <div className="space-y-1">
                        <div className="flex h-2 w-full overflow-hidden rounded-full border border-border/70">
                          <div style={{ width: `${activeLuma.darkPct}%` }} className="bg-zinc-800" title={`暗部 ${activeLuma.darkPct}%`} />
                          <div style={{ width: `${activeLuma.midPct}%` }} className="bg-zinc-500" title={`中间调 ${activeLuma.midPct}%`} />
                          <div style={{ width: `${activeLuma.brightPct}%` }} className="bg-zinc-100" title={`亮部 ${activeLuma.brightPct}%`} />
                        </div>
                        <div className="flex justify-between text-[10px] tabular-nums text-muted-foreground">
                          <span>暗部 {activeLuma.darkPct}%</span>
                          <span>中间调 {activeLuma.midPct}%</span>
                          <span>亮部 {activeLuma.brightPct}%</span>
                        </div>
                      </div>

                      {/* 16 档明度直方图 */}
                      <div className="space-y-1">
                        <div className="flex h-10 items-end gap-0.5 rounded-lg border border-border/60 bg-background px-1.5 pt-1.5 pb-1" aria-label="明度直方图">
                          {activeLuma.histogram.map((h, i) => (
                            <div
                              key={i}
                              style={{ height: `${Math.max(4, h)}%` }}
                              className={cn(
                                'flex-1 rounded-t-[2px]',
                                i < 5 ? 'bg-zinc-500/80' : i < 11 ? 'bg-zinc-400/85' : 'bg-zinc-200/90',
                              )}
                            />
                          ))}
                        </div>
                        <div className="flex justify-between text-[9px] text-muted-foreground">
                          <span>纯黑 0</span>
                          <span>灰度直方图</span>
                          <span>纯白 255</span>
                        </div>
                      </div>

                      <p className="rounded-lg border border-border/60 bg-background/70 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
                        {activeLuma.tip}
                      </p>
                    </>
                  ) : (
                    <p className="text-[11px] text-muted-foreground">正在计算封面明度分布…</p>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </Card>
  )
}
