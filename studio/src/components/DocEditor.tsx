import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { RichText } from '@/components/RichText'
import { useUnsaved } from '@/lib/live'
import { canEditRich } from '@/lib/richText'
import { cn } from '@/lib/utils'

export interface Doc {
  title: string
  body: string
}
const same = (a: Doc, b: Doc) => a.title.trim() === b.title.trim() && a.body.trim() === b.body.trim()
/** 整页的编辑器：标题加正文，停下来就自动保存。正文直接在排好版的样子里写，存成 Markdown；也能切到源码。 */
export function DocEditor({
  value,
  onSave,
  onBack,
  backLabel,
  autoFocus = false,
  placeholder = '写点什么',
  actions,
  details,
}: {
  value: Doc
  onSave: (doc: Doc) => Promise<void>
  onBack: () => void
  backLabel: string
  autoFocus?: boolean
  placeholder?: string
  actions?: (doc: Doc, flush: () => Promise<boolean>) => ReactNode
  details?: ReactNode
}) {
  const [doc, setDoc] = useState(value)
  const [saved, setSaved] = useState(value)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [raw, setRaw] = useState(() => !canEditRich(value.body)) // 有编辑器认不全的写法，就用源码改
  const [note, setNote] = useState(raw ? '这篇里有编辑器认不全的写法，先用源码改，免得丢东西。' : '')
  const page = useRef<HTMLDivElement>(null)
  const state = useRef({ doc, saved, onSave, busy: null as Promise<boolean> | null })
  state.current.doc = doc
  state.current.onSave = onSave
  const dirty = !same(doc, saved)
  useUnsaved('doc-editor', dirty)

  // 别处改了（比如 AI），而这里没有没存的内容，就换成新的
  const seen = useRef(value)
  useEffect(() => {
    if (same(seen.current, value)) return
    seen.current = value
    const s = state.current
    if (same(s.doc, s.saved) && !same(value, s.saved)) {
      setDoc(value)
      setSaved(value)
      s.saved = value
    }
  }, [value.title, value.body]) // eslint-disable-line react-hooks/exhaustive-deps

  /** 存到没有新改动为止；返回 false 表示没存上 */
  const flush = useCallback(async (): Promise<boolean> => {
    const s = state.current
    if (s.busy) await s.busy
    if (same(s.doc, s.saved)) return true
    if (!s.doc.title.trim()) return false
    const sending = s.doc
    s.busy = (async () => {
      setSaving(true)
      try {
        await s.onSave(sending)
        s.saved = sending
        setSaved(sending)
        setError('')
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
  }, [])

  useEffect(() => {
    if (!dirty) return
    const t = window.setTimeout(() => void flush(), 800)
    return () => window.clearTimeout(t)
  }, [doc, dirty, flush])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (same(state.current.doc, state.current.saved)) return
      void flush()
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      void flush() // 离开这一页前把最后几个字存上
    }
  }, [flush])

  const leave = async () => {
    // 没存上就问一声，别悄悄丢掉
    if (!(await flush()) && !window.confirm('刚写的还没保存上，确定离开？')) return
    onBack()
  }

  const status = error ? error : !doc.title.trim() ? '写了标题才会保存' : saving || dirty ? '正在保存' : '已保存'

  return (
    <div
      className="space-y-5"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
          e.preventDefault()
          void flush()
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" onClick={() => void leave()} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel}
        </button>
        <p role={error ? 'alert' : 'status'} className={cn('inline-flex items-center gap-1.5 text-xs', error ? 'text-red-500' : 'text-muted-foreground')}>
          {saving && <Loader2 className="h-3 w-3 animate-spin" />}
          {status}
        </p>
        <span className="flex-1" />
        {actions?.(doc, flush)}
      </div>

      <textarea
        rows={1}
        value={doc.title}
        aria-label="标题"
        placeholder="标题"
        maxLength={200}
        onChange={(e) => setDoc({ ...doc, title: e.target.value.replace(/\n/g, ' ') })}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          page.current?.querySelector<HTMLElement>('[aria-label=内容]')?.focus()
        }}
        className="field-sizing-content block w-full resize-none overflow-hidden bg-transparent text-2xl font-bold leading-snug tracking-tight placeholder:text-muted-foreground/50 focus:outline-none"
      />
      {details}

      {note && <p role="status" className="text-xs text-muted-foreground">{note}</p>}
      <div ref={page} className="relative rounded-2xl border border-border bg-card">
        <button
          type="button"
          aria-pressed={raw}
          onClick={() => {
            if (raw && !canEditRich(doc.body)) return setNote('里面有编辑器认不全的写法，切过去会丢东西，先留在源码这边。')
            setNote('')
            setRaw(!raw)
          }}
          className={cn(
            'absolute right-3 top-2.5 z-10 cursor-pointer rounded-md px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            raw ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {raw ? '回到编辑' : 'Markdown'}
        </button>
        {raw ? (
          <textarea
            value={doc.body}
            aria-label="内容"
            placeholder={placeholder}
            onChange={(e) => setDoc({ ...doc, body: e.target.value })}
            className="field-sizing-content block min-h-[60vh] w-full resize-none bg-transparent p-5 pt-12 font-mono text-[13px] leading-7 placeholder:text-muted-foreground/60 focus:outline-none"
          />
        ) : (
          <RichText value={doc.body} onChange={(body) => setDoc((d) => ({ ...d, body }))} placeholder={placeholder} autoFocus={autoFocus} />
        )}
      </div>
    </div>
  )
}
