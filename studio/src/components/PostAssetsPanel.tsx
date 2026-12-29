import { useEffect, useRef, useState } from 'react'
import { Download, Loader2, Plus } from 'lucide-react'
import { HOME } from '@/lib/workspace'
import { FolderPath } from '@/components/FolderPath'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

interface Asset { name: string; path: string; kind: 'image' | 'video' | 'audio'; size: number; note: string; url: string }

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const API = '/api/post-assets'

function Note({ asset, onSave }: { asset: Asset; onSave: (note: string) => void }) {
  const [text, setText] = useState(asset.note)
  const typing = useRef(false)
  // AI 改了说明就换成新的，正在打字时不动
  useEffect(() => {
    if (!typing.current) setText(asset.note)
  }, [asset.note])
  return (
    <input
      value={text}
      aria-label={`${asset.name} 的说明`}
      placeholder="从哪来、用在哪"
      onFocus={() => { typing.current = true }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        typing.current = false
        if (text.trim() !== asset.note) onSave(text.trim())
      }}
      onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
      className={cn('w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-xs text-muted-foreground hover:border-border focus:border-border focus:text-foreground', FOCUS)}
    />
  )
}

/** 创作专区「素材」：只给这一条作品用的图、视频、声音 */
export function PostAssetsPanel({ projectId, postId, active, onOpenImage }: {
  projectId: string
  postId: string
  active: boolean
  onOpenImage: (url: string) => void
}) {
  const [items, setItems] = useState<Asset[] | null>(null)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState('')
  const [over, setOver] = useState(false)
  const picker = useRef<HTMLInputElement>(null)

  const call = async (query: Record<string, string>, init?: RequestInit) => {
    const r = await fetch(`${API}?${new URLSearchParams(query)}`, { cache: 'no-store', ...init })
    const d = await r.json().catch(() => ({}))
    if (!r.ok || !d.items) throw new Error(d.error || '后台没有这个功能，请重启 Studio 再试')
    setItems(d.items)
  }
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))

  useEffect(() => {
    if (!active) return
    const load = () => void call({ projectId, postId }).then(() => setError(''), fail)
    load()
    window.addEventListener('studio:refresh', load)
    return () => window.removeEventListener('studio:refresh', load)
  }, [projectId, postId, active])

  const add = async (files: File[]) => {
    if (adding) return
    setError('')
    const failed: string[] = []
    for (const f of files) {
      setAdding(f.name)
      try {
        await call({ projectId, postId, name: f.name }, { method: 'POST', body: f })
      } catch (e) {
        failed.push(`${f.name}：${e instanceof Error ? e.message : e}`)
      }
    }
    setAdding('')
    if (failed.length) setError(failed.join('；'))
  }
  const saveNote = (name: string, note: string) =>
    void call({}, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, postId, name, note }) }).then(() => setError(''), fail)

  return (
    <div
      className={cn('space-y-4 rounded-2xl', over && 'outline-dashed outline-2 outline-offset-8 outline-primary')}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        void add([...e.dataTransfer.files])
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">
            这条作品的素材 {items && <span className="font-normal tabular-nums text-muted-foreground">{items.length}</span>}
          </h2>
          <FolderPath path={`${HOME}/media/${projectId}/posts/${postId}/assets/`} />
        </div>
        <Button size="sm" variant="outline" disabled={Boolean(adding)} onClick={() => picker.current?.click()}>
          {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          {adding ? '正在放进来' : '添加'}
        </Button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          accept="image/*,video/*,audio/*"
          onChange={(e) => {
            void add([...(e.target.files || [])])
            e.target.value = ''
          }}
        />
      </div>

      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}

      {!items ? (
        !error && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label="正在读取素材" />
      ) : !items.length ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">把只有这条用得到的图、视频、声音拖进来</Card>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((a) => (
            <li key={a.path} className="overflow-hidden rounded-2xl border border-border bg-card">
              {a.kind === 'image' ? (
                <button type="button" aria-label={`看大图 ${a.name}`} onClick={() => onOpenImage(a.url)} className={cn('block w-full cursor-zoom-in', FOCUS)}>
                  <img src={a.url} alt="" loading="lazy" className="h-36 w-full bg-muted/40 object-contain" />
                </button>
              ) : a.kind === 'video' ? (
                <video src={`${a.url}#t=1`} controls preload="metadata" playsInline className="h-36 w-full bg-black object-contain" />
              ) : (
                <div className="flex h-36 items-center bg-muted/40 px-3"><audio src={a.url} controls preload="none" className="h-9 w-full" /></div>
              )}
              <div className="space-y-0.5 px-2 py-2">
                <div className="flex items-center gap-2 px-1.5">
                  <span className="min-w-0 flex-1 truncate text-sm" title={a.name}>{a.name}</span>
                  <a href={a.url} download={a.name} title="下载" aria-label={`下载 ${a.name}`} className={cn('rounded text-muted-foreground hover:text-foreground', FOCUS)}>
                    <Download className="h-3.5 w-3.5" />
                  </a>
                </div>
                <Note asset={a} onSave={(note) => saveNote(a.name, note)} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
