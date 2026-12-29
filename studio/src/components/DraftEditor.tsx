import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, Loader2 } from 'lucide-react'
import { RichText } from '@/components/RichText'
import { useUnsaved } from '@/lib/live'
import { canEditRich } from '@/lib/richText'
import { cn } from '@/lib/utils'

const same = (a: string, b: string) => a.replace(/\r\n?/g, '\n').trim() === b.replace(/\r\n?/g, '\n').trim()

/** 作品稿子（draft.md）所见即所得编辑器：直接排版编辑、停下来自动保存，也可切到 Markdown 源码。 */
export function DraftEditor({
  projectId,
  postId,
  value,
  onSaved,
}: {
  projectId: string
  postId: string
  value: string
  onSaved?: (draft: string, meta?: { title?: string; summary?: string }) => void
}) {
  const [text, setText] = useState(value)
  const [saved, setSaved] = useState(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [raw, setRaw] = useState(() => !canEditRich(value))
  const [note, setNote] = useState(raw ? '这篇稿子里有编辑器认不全的写法，先用源码改，免得丢东西。' : '')

  const state = useRef({ text, saved, onSaved, busy: null as Promise<boolean> | null })
  state.current.text = text
  state.current.onSaved = onSaved

  const dirty = !same(text, saved)
  useUnsaved(`draft:${projectId}/${postId}`, dirty)

  // 外部（比如 AI）改了 draft.md，而本地没有未保存改动时同步进来
  const seen = useRef(value)
  useEffect(() => {
    if (same(seen.current, value)) return
    seen.current = value
    const s = state.current
    if (same(s.text, s.saved) && !same(value, s.saved)) {
      setText(value)
      setSaved(value)
      s.saved = value
    }
  }, [value])

  const flush = useCallback(async (): Promise<boolean> => {
    const s = state.current
    if (s.busy) await s.busy
    if (same(s.text, s.saved)) return true
    const sending = s.text
    s.busy = (async () => {
      setSaving(true)
      try {
        const res = await fetch('/api/draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, postId, content: sending }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.ok) throw new Error(data.error || '保存稿子失败')
        s.saved = sending
        seen.current = sending
        setSaved(sending)
        setError('')
        s.onSaved?.(sending, { title: data.title, summary: data.summary })
        return true
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        return false
      } finally {
        s.busy = null
        setSaving(false)
      }
    })()
    return s.busy
  }, [projectId, postId])

  useEffect(() => {
    if (!dirty) return
    const t = window.setTimeout(() => void flush(), 800)
    return () => window.clearTimeout(t)
  }, [text, dirty, flush])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (same(state.current.text, state.current.saved)) return
      void flush()
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      void flush()
    }
  }, [flush])

  const status = error ? error : saving || dirty ? '正在保存…' : '已自动保存'
  const charCount = text.replace(/\s+/g, '').length

  return (
    <div
      className="space-y-2"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
          e.preventDefault()
          void flush()
        }
      }}
    >
      {note && <p role="status" className="text-xs text-muted-foreground">{note}</p>}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/20 px-4 py-2 text-xs">
          <p role={error ? 'alert' : 'status'} className={cn('inline-flex items-center gap-1.5', error ? 'text-red-500' : 'text-muted-foreground')}>
            {saving && <Loader2 className="h-3 w-3 animate-spin" />}
            {status}
            <span className="text-border">·</span>
            <span className="tabular-nums">{charCount} 字</span>
          </p>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(text)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? '已复制' : '复制'}
            </button>
            <button
              type="button"
              aria-pressed={raw}
              onClick={() => {
                if (raw && !canEditRich(text)) {
                  setNote('里面有编辑器认不全的写法，切过去会丢东西，先留在源码这边。')
                  return
                }
                setNote('')
                setRaw(!raw)
              }}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                raw ? 'bg-accent font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {raw ? '回到编辑' : 'Markdown'}
            </button>
          </div>
        </div>

        {raw ? (
          <textarea
            value={text}
            aria-label="内容"
            placeholder="开始写稿子、口播稿或分镜…"
            onChange={(e) => setText(e.target.value)}
            className="field-sizing-content block min-h-[55vh] w-full resize-none bg-transparent p-5 font-mono text-[13px] leading-7 placeholder:text-muted-foreground/60 focus:outline-none"
          />
        ) : (
          <RichText value={text} onChange={setText} placeholder="开始写稿子、口播稿或分镜…" />
        )}
      </div>
    </div>
  )
}
