import { useEffect, useState, type ReactNode } from 'react'
import { Check, ChevronRight, Copy, Download, FileCode2, FileText, Folder, Loader2, Play, X } from 'lucide-react'
import { HOME } from '@/lib/workspace'
import { FolderPath } from '@/components/FolderPath'
import { DraftEditor } from '@/components/DraftEditor'
import { Markdown } from '@/components/Markdown'
import { CoverPanel } from '@/components/CoverPanel'
import { PostAssetsPanel } from '@/components/PostAssetsPanel'
import { VoicePanel } from '@/components/VoicePanel'
import { PlatformLogo } from '@/components/PlatformLogo'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { isSameAsset, PLATFORMS } from '@/lib/platformAssets'
import type { PostPublishConfig } from '@/lib/publishConfig'
import { WORK_TABS, type WorkTab } from '@/lib/router'
import { cn } from '@/lib/utils'

interface WorkFile {
  name: string
  path: string
  kind: 'video' | 'image' | 'audio' | 'text' | 'code' | 'other'
  size: number
  mtimeMs: number
  url: string
}
interface WorkFolder {
  name: string
  path: string
  count: number
  thumbs: string[]
  clip?: string // 没有图时，用这个视频的画面
}
interface WorkDir {
  dir: string
  folders: WorkFolder[]
  files: WorkFile[]
}

// 常见的英文文件夹名，旁边配上中文说明
const FOLDER_LABEL: Record<string, string> = {
  assets: '素材', cover: '封面', covers: '封面', film: '影片制作', sound: '声音', voiceover: '口播', sections: '分段', lines: '单句', audio: '声音', music: '音乐', preview: '预览图', look: '效果图',
  hook: '开头', opening: '开头', en: '英文版', frames: '逐帧画面', scripts: '脚本', recordings: '录屏', recording: '录屏', shots: '镜头',
  images: '图片', photos: '照片', stickers: '贴纸', fonts: '字体', render: '渲染', renders: '渲染', out: '导出', output: '导出', studio: '网页版',
}
const PART: Record<WorkTab, string> = { cover: '标题和封面', voice: '口播', draft: '稿子', assets: '素材', files: '文件' }
const PAGE = 48
const MAX_TEXT = 400 * 1024
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

const formatSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`)

/** 先列一部分，多的点一下再出来；有的文件夹里有几千张逐帧画面 */
function Section({ title, count, children }: { title: string; count: number; children: (shown: number) => ReactNode }) {
  const [shown, setShown] = useState(PAGE)
  if (!count) return null
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold">
        {title} <span className="font-normal tabular-nums text-muted-foreground">{count}</span>
      </h2>
      {children(shown)}
      {count > shown && (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setShown((n) => n + PAGE)}>
          再看 {Math.min(PAGE, count - shown)} 个
        </Button>
      )}
    </section>
  )
}

/** 看视频或读文稿 */
function Viewer({ file, onClose }: { file: WorkFile; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const isVideo = file.kind === 'video'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  useEffect(() => {
    if (isVideo) return
    if (file.size > MAX_TEXT) return setError('文件太大，不在这里显示，请下载后打开。')
    let alive = true
    fetch(file.url, { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => alive && setText(t), () => alive && setError('文件读不出来。'))
    return () => {
      alive = false
    }
  }, [file, isVideo])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={file.name} className={cn('flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl', isVideo ? 'max-w-4xl' : 'max-w-3xl')}>
        <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
          <span className="min-w-0 flex-1 truncate text-sm font-medium" title={file.name}>{file.name}</span>
          {text !== null && (
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await navigator.clipboard.writeText(text)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? '已复制' : '复制全文'}
            </Button>
          )}
          <a href={file.url} download={file.name} title="下载" aria-label={`下载 ${file.name}`} className={cn('rounded-md p-2 text-muted-foreground hover:text-foreground', FOCUS)}>
            <Download className="h-4 w-4" />
          </a>
          <Button autoFocus size="icon" variant="ghost" title="关闭" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        {isVideo ? (
          <video src={file.url} controls autoPlay playsInline className="max-h-[75vh] w-full bg-black" />
        ) : (
          <div className="overflow-y-auto p-6">
            {error ? (
              <p className="text-sm text-muted-foreground">{error}</p>
            ) : text === null ? (
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label="正在读取" />
            ) : /\.md$/i.test(file.name) ? (
              <Markdown source={text} breaks />
            ) : (
              <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">{text}</pre>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** 创作专区：稿子、成片、素材和工程文件，按文件夹看 */
export function WorkPanel({
  projectId,
  postId,
  dir,
  part,
  draft,
  config,
  onOpenPart,
  onOpenDir,
  onOpenImage,
  account,
  onConfig,
  onDraftSaved,
}: {
  projectId: string
  postId: string
  dir: string
  part: WorkTab
  draft: string
  config?: PostPublishConfig
  onOpenPart: (part: WorkTab) => void
  onOpenDir: (dir: string) => void
  onOpenImage: (url: string) => void
  account: { name: string; iconUrl: string | null }
  onConfig: (config: PostPublishConfig) => void
  onDraftSaved?: (draft: string, meta?: { title?: string; summary?: string }) => void
}) {
  const [data, setData] = useState<WorkDir | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<WorkFile | null>(null)

  useEffect(() => {
    let alive = true
    setData(null)
    setError('')
    const load = () =>
      fetch(`/api/files?${new URLSearchParams({ projectId, postId, dir })}`, { cache: 'no-store' })
        .then(async (r) => {
          const d = await r.json().catch(() => ({}))
          if (!r.ok || !d.files) throw new Error(d.error || '后台没有这个功能，请重启 Studio 再试')
          return d as WorkDir
        })
        .then((d) => alive && (setData(d), setError('')), (e) => alive && setError(e instanceof Error ? e.message : String(e)))
    void load()
    window.addEventListener('studio:refresh', load)
    return () => {
      alive = false
      window.removeEventListener('studio:refresh', load)
    }
  }, [projectId, postId, dir])

  const usedBy = (f: WorkFile) => {
    const on = PLATFORMS.filter((p) => [config?.[p]?.videoUrl, config?.[p]?.coverUrl, config?.[p]?.coverUrlLandscape].some((u) => isSameAsset(u, f.url)))
    return on.length ? (
      <span className="flex shrink-0 items-center gap-1" title="这些平台在用">
        {on.map((p) => <PlatformLogo key={p} platform={p} label className="h-3.5 w-3.5" />)}
      </span>
    ) : null
  }
  const of = (...kinds: WorkFile['kind'][]) => (data?.files || []).filter((f) => kinds.includes(f.kind))
  const tabs = WORK_TABS
  const shown = tabs.includes(part) ? part : 'cover'
  const isDraft = (f: WorkFile) => !dir && Boolean(draft) && /^(raw\/)?draft\.md$/.test(f.path)
  const images = of('image')
  const videos = of('video')
  const audio = of('audio')
  const texts = of('text').filter((f) => !isDraft(f))
  const rest = of('code', 'other')
  const crumbs = dir ? dir.replace(/^raw\//, '').split('/') : []
  const base = dir.startsWith('raw/') ? 'raw/' : ''

  const row = (f: WorkFile) => {
    const readable = f.kind !== 'other'
    const Icon = f.kind === 'text' ? FileText : FileCode2
    return (
      <li key={f.path} className="flex items-center gap-2 rounded-xl border border-border bg-card pr-3">
        <button type="button" disabled={!readable} onClick={() => setOpen(f)} className={cn('flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-sm enabled:cursor-pointer enabled:hover:text-primary', FOCUS)}>
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate" title={f.name}>{f.name}</span>
        </button>
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatSize(f.size)}</span>
        <a href={f.url} download={f.name} title="下载" aria-label={`下载 ${f.name}`} className={cn('rounded text-muted-foreground hover:text-foreground', FOCUS)}>
          <Download className="h-3.5 w-3.5" />
        </a>
      </li>
    )
  }

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="创作专区" className="flex gap-6 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none]">
        {tabs.map((t) => (
          <button
            key={t}
            id={`work-tab-${t}`}
            type="button"
            role="tab"
            aria-selected={shown === t}
            aria-controls={`work-${t}`}
            onClick={() => onOpenPart(t)}
            className={cn('shrink-0 cursor-pointer rounded-t border-b-2 px-0.5 pb-2.5 pt-1 text-sm', shown === t ? 'border-primary font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground', FOCUS)}
          >
            {PART[t]}
          </button>
        ))}
      </div>

      {/* 切走只是藏起来，没保存的修改还在 */}
      <div role="tabpanel" id="work-cover" aria-labelledby="work-tab-cover" hidden={shown !== 'cover'}>
        <CoverPanel projectId={projectId} postId={postId} account={account} onConfig={onConfig} onOpenImage={onOpenImage} />
      </div>
      <div role="tabpanel" id="work-voice" aria-labelledby="work-tab-voice" hidden={shown !== 'voice'}>
        <VoicePanel projectId={projectId} postId={postId} active={shown === 'voice'} />
      </div>
      <div role="tabpanel" id="work-draft" aria-labelledby="work-tab-draft" hidden={shown !== 'draft'}>
        <DraftEditor projectId={projectId} postId={postId} value={draft} onSaved={onDraftSaved} />
      </div>
      <div role="tabpanel" id="work-assets" aria-labelledby="work-tab-assets" hidden={shown !== 'assets'}>
        <PostAssetsPanel key={`${projectId}/${postId}`} projectId={projectId} postId={postId} active={shown === 'assets'} onOpenImage={onOpenImage} />
      </div>

      {shown === 'files' && (
        <div role="tabpanel" id="work-files" aria-labelledby="work-tab-files" className="space-y-7">
          <div>
            <nav aria-label="文件夹位置" className="flex flex-wrap items-center gap-1 text-sm">
              <button type="button" onClick={() => onOpenDir('')} disabled={!dir} className={cn('rounded font-semibold enabled:cursor-pointer enabled:text-muted-foreground enabled:hover:text-foreground', FOCUS)}>
                全部文件
              </button>
              {crumbs.map((name, i) => {
                const last = i === crumbs.length - 1
                return (
                  <span key={i} className="flex items-center gap-1">
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                    <button type="button" disabled={last} onClick={() => onOpenDir(base + crumbs.slice(0, i + 1).join('/'))} className={cn('rounded enabled:cursor-pointer enabled:text-muted-foreground enabled:hover:text-foreground', last && 'font-semibold', FOCUS)}>
                      {FOLDER_LABEL[name.toLowerCase()] || name}
                    </button>
                  </span>
                )
              })}
            </nav>
            <FolderPath path={`${HOME}/media/${projectId}/posts/${postId}/${dir ? `${dir}/` : ''}`} />
          </div>

          {error ? (
            <Card role="alert" className="p-8 text-center text-sm text-muted-foreground">{error}</Card>
          ) : !data ? (
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label="正在读取文件夹" />
          ) : (
            <div key={dir} className="space-y-7">
              <Section title="文件夹" count={data.folders.length}>
                {(n) => (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {data.folders.slice(0, n).map((f) => {
                      const label = FOLDER_LABEL[f.name.toLowerCase()]
                      return (
                        <li key={f.path}>
                          <button type="button" onClick={() => onOpenDir(f.path)} className={cn('w-full cursor-pointer overflow-hidden rounded-2xl border border-border bg-card text-left transition-colors hover:border-primary/50', FOCUS)}>
                            <span className="flex h-24 items-center justify-center gap-px overflow-hidden bg-muted/50">
                              {f.thumbs.length ? (
                                f.thumbs.map((t) => <img key={t} src={t} alt="" loading="lazy" className="h-full min-w-0 flex-1 object-cover" />)
                              ) : f.clip ? (
                                <video src={`${f.clip}#t=1`} preload="metadata" muted playsInline tabIndex={-1} className="h-full w-full object-cover" />
                              ) : (
                                <Folder className="h-8 w-8 text-muted-foreground/60" />
                              )}
                            </span>
                            <span className="flex items-baseline gap-2 px-3.5 py-2.5">
                              <span className="truncate text-sm font-medium" title={f.name}>{label || f.name}</span>
                              {label && <span className="truncate font-mono text-[11px] text-muted-foreground">{f.name}</span>}
                              <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">{f.count} 项</span>
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Section>

              <Section title="视频" count={videos.length}>
                {(n) => (
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {videos.slice(0, n).map((f) => (
                      <li key={f.path}>
                        <button type="button" onClick={() => setOpen(f)} className={cn('w-full cursor-pointer overflow-hidden rounded-2xl border border-border bg-card text-left transition-colors hover:border-primary/50', FOCUS)}>
                          <span className="relative block h-36 bg-black">
                            <video src={`${f.url}#t=1`} preload="metadata" muted playsInline tabIndex={-1} className="h-full w-full object-contain" />
                            <span className="absolute inset-0 flex items-center justify-center">
                              <span className="rounded-full bg-black/60 p-2.5"><Play className="h-4 w-4 fill-white text-white" /></span>
                            </span>
                          </span>
                          <span className="flex items-center gap-2 px-3.5 py-2.5">
                            <span className="min-w-0 flex-1 truncate text-sm" title={f.name}>{f.name}</span>
                            {usedBy(f)}
                            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatSize(f.size)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="图片" count={images.length}>
                {(n) => (
                  <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                    {images.slice(0, n).map((f) => (
                      <li key={f.path}>
                        <button type="button" onClick={() => onOpenImage(f.url)} title={`${f.name} · ${formatSize(f.size)}`} className={cn('w-full cursor-zoom-in overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-primary/50', FOCUS)}>
                          <img src={f.url} alt="" loading="lazy" className="h-28 w-full bg-muted/40 object-contain" />
                          <span className="flex items-center gap-1.5 px-2.5 py-1.5">
                            <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{f.name}</span>
                            {usedBy(f)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="声音" count={audio.length}>
                {(n) => (
                  <ul className="grid gap-3 md:grid-cols-2">
                    {audio.slice(0, n).map((f) => (
                      <li key={f.path} className="rounded-xl border border-border bg-card px-3.5 py-3">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <span className="truncate text-sm" title={f.name}>{f.name}</span>
                          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatSize(f.size)}</span>
                        </div>
                        <audio src={f.url} controls preload="none" className="h-9 w-full" />
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="文稿" count={texts.length}>
                {(n) => <ul className="grid gap-2 md:grid-cols-2">{texts.slice(0, n).map(row)}</ul>}
              </Section>

              {rest.length > 0 && (
                <details>
                  <summary className={cn('cursor-pointer rounded text-sm font-semibold', FOCUS)}>
                    工程文件 <span className="font-normal tabular-nums text-muted-foreground">{rest.length}</span>
                  </summary>
                  <ul className="mt-3 grid gap-2 md:grid-cols-2">{rest.slice(0, 200).map(row)}</ul>
                </details>
              )}

              {data.folders.length + data.files.length === 0 && !(!dir && draft) && (
                <Card className="p-10 text-center text-sm text-muted-foreground">{dir ? '空文件夹' : '暂无文件'}</Card>
              )}
            </div>
          )}
        </div>
      )}

      {open && <Viewer key={open.path} file={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
