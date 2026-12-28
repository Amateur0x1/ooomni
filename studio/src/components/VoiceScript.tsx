import { useEffect, useRef, useState } from 'react'
import { Check, MessageSquare, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useUnsaved } from '@/lib/live'
import { fromText, matches, toText } from '@/lib/scriptText'
import { cn } from '@/lib/utils'

export interface ScriptItem { type: 'section' | 'line' | 'remark'; text: string; pause?: number | null; note?: string }
export interface VoiceScriptData { version: string; items: ScriptItem[]; approved: boolean; ask: string }
type Row = ScriptItem & { id: number }

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const AS_TEXT = 'ooomni:voice-as-text' // 记住上次用哪种写法
let nextId = 1
const row = (item: ScriptItem): Row => ({ ...item, id: nextId++ })
const blank = (): Row => row({ type: 'line', text: '', pause: null, note: '' })
const plain = (rows: Row[]) => JSON.stringify(rows.filter((r) => r.type !== 'line' || r.text.trim()).map(({ type, text, pause, note }) => [type, text.trim(), pause ?? null, (note || '').trim()]))

/** 贴进来一整段，就按句号和换行拆开；太长的再从逗号拆 */
export function splitText(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((p) => p.match(/[^。？！?!]+[。？！?!]*["”』」）)]*/g) || [])
    .flatMap((s) => (s.trim().length > 40 ? s.match(/.{8,}?(?:[，；,;]|$)|.+$/g) || [s] : [s]))
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s))
}

/** 大概念多久：一秒约六个字，加上停顿 */
const estimate = (rows: Row[]) => rows.reduce((n, r) => (r.type === 'line' && r.text.trim() ? n + r.text.replace(/[^\p{L}\p{N}]/gu, '').length / 6.1 + (r.pause ?? 0.4) : n), 0)

/** 对稿：一句一行。回车拆成两句，在句首按退格并到上一句 */
export function VoiceScript({ script, spoken, onSave, start }: { script: VoiceScriptData; spoken: string[] | null; onSave: (items: ScriptItem[], version: string, approve: boolean) => Promise<boolean>; start: boolean }) {
  const [rows, setRows] = useState<Row[]>(() => (script.items.length ? script.items.map(row) : [blank()]))
  const [base, setBase] = useState(script)
  const [noting, setNoting] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [asText, setAsText] = useState(() => localStorage.getItem(AS_TEXT) === '1')
  const [typed, setTyped] = useState('') // 正在打的原文，空行也留着
  const known = useRef<Row[]>(rows)
  const list = useRef<HTMLDivElement>(null)
  const focus = useRef<{ id: number; at: number } | null>(start ? { id: rows[0].id, at: 0 } : null)
  const dirty = plain(rows) !== plain(base.items.map(row))
  useUnsaved('voice-script', dirty)

  // AI 改了稿子就换成新的；自己正在改的时候不动，存的时候会提醒
  useEffect(() => {
    if (script.version === base.version || dirty) return
    setBase(script)
    setRows(script.items.length ? script.items.map(row) : [blank()])
  }, [script, base, dirty])

  useEffect(() => {
    const f = focus.current
    if (!f) return
    focus.current = null
    const el = list.current?.querySelector<HTMLTextAreaElement>(`textarea[data-id="${f.id}"]`)
    el?.focus({ preventScroll: true })
    el?.setSelectionRange(f.at, f.at)
    el?.scrollIntoView({ block: 'nearest' })
  })

  const set = (id: number, change: Partial<Row>) => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...change } : r)))
  const remove = (id: number) => setRows((all) => {
    const left = all.filter((r) => r.id !== id)
    return left.some((r) => r.type === 'line') ? left : [...left, blank()]
  })
  const insertAfter = (id: number, added: Row[], change: Partial<Row> = {}) =>
    setRows((all) => all.flatMap((r) => (r.id === id ? [{ ...r, ...change }, ...added] : [r])))

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>, r: Row) => {
    if (e.nativeEvent.isComposing) return
    const el = e.currentTarget
    if (e.key === 'Enter') {
      e.preventDefault()
      // 停顿和留言跟着后半句走，前半句的停顿重新按标点算
      const rest = row({ type: 'line', text: r.text.slice(el.selectionEnd).trimStart(), pause: r.pause, note: r.note })
      focus.current = { id: rest.id, at: 0 }
      insertAfter(r.id, [rest], { text: r.text.slice(0, el.selectionStart).trimEnd(), pause: null, note: '' })
    } else if (e.key === 'Backspace' && el.selectionStart === 0 && el.selectionEnd === 0) {
      const before = rows[rows.findIndex((x) => x.id === r.id) - 1]
      if (before?.type !== 'line') return
      e.preventDefault()
      focus.current = { id: before.id, at: before.text.length }
      setRows((all) => all.filter((x) => x.id !== r.id).map((x) => (x.id === before.id ? { ...x, text: before.text + r.text, pause: r.pause, note: [before.note, r.note].filter(Boolean).join('；') } : x)))
    }
  }
  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>, r: Row) => {
    const text = e.clipboardData.getData('text/plain')
    if (r.text.trim() || !/\n|[。？！].*[。？！]/s.test(text.trim())) return
    const parts = splitText(text).map((t) => row({ type: 'line', text: t, pause: null, note: '' }))
    if (!parts.length) return
    e.preventDefault()
    focus.current = { id: parts[parts.length - 1].id, at: parts[parts.length - 1].text.length }
    setRows((all) => all.flatMap((x) => (x.id === r.id ? parts : [x])))
  }

  const save = async (approve: boolean) => {
    setSaving(true)
    const items = rows.map(({ id: _id, ...item }) => item)
    if (await onSave(items, base.version, approve)) setBase({ ...base, version: '', items }) // 存好的新版马上从上面传下来
    setSaving(false)
  }

  const text = matches(typed, rows) ? typed : toText(rows)
  const type = (value: string) => {
    setTyped(value)
    const next = fromText(value, rows, known.current, () => nextId++)
    setRows(next.some((x) => x.type !== 'remark') ? next : [...next, blank()])
  }
  const addLine = (after: number) => {
    const b = blank()
    focus.current = { id: b.id, at: 0 }
    insertAfter(after, [b])
  }

  const lines = rows.filter((r) => r.type === 'line' && r.text.trim())
  const notes = lines.filter((r) => r.note?.trim()).length
  const left = spoken ? [...spoken] : null
  const fresh = new Set(left ? lines.filter((r) => { const i = left.indexOf(r.text.trim()); if (i >= 0) left.splice(i, 1); return i < 0 }).map((r) => r.id) : [])
  const seconds = estimate(rows)
  let n = 0

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border px-5 pt-3">
        <div role="group" aria-label="怎么改稿" className="flex gap-0.5 rounded-lg border border-border bg-muted/60 p-0.5">
          {[false, true].map((t) => (
            <button
              key={String(t)}
              type="button"
              aria-pressed={asText === t}
              onClick={() => {
                known.current = rows
                setTyped(toText(rows))
                setAsText(t)
                localStorage.setItem(AS_TEXT, t ? '1' : '')
              }}
              className={cn('cursor-pointer rounded-md px-2.5 py-1 text-xs', asText === t ? 'bg-background font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground', FOCUS)}
            >
              {t ? '纯文本' : '逐句'}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{asText ? '换行就是下一句，「## 开头」是段落名。停顿和留言都还在，切回逐句能看到。' : '回车加一句，在句首按退格并到上一句。'}</p>
      </div>
      {asText && (
        <div className="px-5 py-3">
          <div className="grid rounded-lg border border-border bg-background text-sm leading-7 focus-within:ring-2 focus-within:ring-ring">
            <span aria-hidden className="invisible whitespace-pre-wrap break-words px-4 py-3 [grid-area:1/1]">{`${text}\n `}</span>
            <textarea
              value={text}
              aria-label="口播稿全文"
              placeholder="一行写一句，或者把整篇稿子贴进来"
              onChange={(e) => type(e.target.value)}
              className="min-h-60 resize-none overflow-hidden break-words bg-transparent px-4 py-3 outline-none [grid-area:1/1] placeholder:text-muted-foreground"
            />
          </div>
        </div>
      )}
      <div ref={list} className={cn('py-2', asText && 'hidden')}>
        {rows.map((r, at) => {
          if (r.type === 'remark') return null
          if (r.type === 'section')
            return (
              <div key={r.id} className="group flex items-center gap-2 px-5 pb-1 pt-4">
                <input
                  value={r.text}
                  onChange={(e) => set(r.id, { text: e.target.value })}
                  aria-label="段落名字"
                  placeholder="这一段叫什么"
                  className={cn('min-w-0 flex-1 rounded bg-transparent text-sm font-semibold placeholder:font-normal placeholder:text-muted-foreground', FOCUS)}
                />
                <button type="button" title="去掉这个段落名，句子留着" aria-label={`去掉段落名 ${r.text}`} onClick={() => remove(r.id)} className={cn('cursor-pointer rounded p-1.5 text-muted-foreground hover:text-foreground', FOCUS)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          n++
          const next = rows.slice(at + 1).find((x) => x.type !== 'remark')
          return (
            <div key={r.id} className="px-5 py-0.5">
              <div className="flex items-start gap-2 rounded-lg focus-within:bg-muted/60 hover:bg-muted/40">
                <span className={cn('w-7 shrink-0 pt-2 text-right text-xs tabular-nums', fresh.has(r.id) ? 'font-semibold text-primary' : 'text-muted-foreground')} title={fresh.has(r.id) ? '这句改过，定稿后会重念' : undefined}>{n}</span>
                {/* 后面那层和输入框叠在一起，字多了自己变高 */}
                <div className="grid min-w-0 flex-1 text-sm leading-6">
                  <span aria-hidden className="invisible whitespace-pre-wrap break-words px-1.5 py-1.5 [grid-area:1/1]">{r.text || ' '}</span>
                  <textarea
                    data-id={r.id}
                    rows={1}
                    value={r.text}
                    aria-label={`第 ${n} 句`}
                    placeholder={rows.length === 1 ? '写第一句，或者把整篇稿子贴进来' : ''}
                    onChange={(e) => set(r.id, { text: e.target.value.replace(/\n/g, ' ') })}
                    onKeyDown={(e) => onKey(e, r)}
                    onPaste={(e) => onPaste(e, r)}
                    className="resize-none overflow-hidden break-words bg-transparent px-1.5 py-1.5 outline-none [grid-area:1/1] placeholder:text-muted-foreground"
                  />
                </div>
                <label className="flex shrink-0 items-center gap-1 pt-1.5 text-xs text-muted-foreground" title="念完停几秒，空着就按标点来">
                  <span className="hidden sm:inline">停</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.1}
                    value={r.pause ?? ''}
                    placeholder="自动"
                    aria-label={`第 ${n} 句念完停几秒`}
                    onChange={(e) => set(r.id, { pause: e.target.value === '' ? null : Math.min(10, Math.max(0, Number(e.target.value))) })}
                    className={cn('h-6 w-12 rounded border border-transparent bg-transparent text-center tabular-nums text-foreground placeholder:text-muted-foreground hover:border-border [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none', FOCUS)}
                  />
                </label>
                <button type="button" title="让 AI 改这句" aria-label={`让 AI 改第 ${n} 句`} aria-expanded={noting === r.id} onClick={() => setNoting(noting === r.id ? null : r.id)} className={cn('mt-0.5 shrink-0 cursor-pointer rounded p-1.5', r.note?.trim() ? 'text-primary' : 'text-muted-foreground hover:text-foreground', FOCUS)}>
                  <MessageSquare className="h-3.5 w-3.5" />
                </button>
                <button type="button" title="删掉这句" aria-label={`删掉第 ${n} 句`} onClick={() => remove(r.id)} className={cn('mr-1 mt-0.5 shrink-0 cursor-pointer rounded p-1.5 text-muted-foreground hover:text-foreground', FOCUS)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {(noting === r.id || r.note) && (
                <div className="ml-9 mt-1 flex items-center gap-2 pb-1.5">
                  <span className="shrink-0 text-xs text-primary">让 AI 改</span>
                  <input
                    autoFocus={noting === r.id}
                    value={r.note || ''}
                    maxLength={300}
                    onChange={(e) => set(r.id, { note: e.target.value })}
                    onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && setNoting(null)}
                    aria-label={`第 ${n} 句想怎么改`}
                    placeholder="想怎么改？比如：口语一点"
                    className={cn('h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 text-sm', FOCUS)}
                  />
                </div>
              )}
              {next?.type === 'section' && (
                <Button size="sm" variant="ghost" className="ml-7 text-muted-foreground" onClick={() => addLine(r.id)}>
                  <Plus className="h-3.5 w-3.5" />加一句
                </Button>
              )}
            </div>
          )
        })}
        <div className="flex gap-1 px-5 pl-12 pt-2">
          <Button size="sm" variant="ghost" onClick={() => { const b = blank(); focus.current = { id: b.id, at: 0 }; setRows((all) => [...all, b]) }}>
            <Plus className="h-3.5 w-3.5" />加一句
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { const b = blank(); focus.current = { id: b.id, at: 0 }; setRows((all) => [...all, row({ type: 'section', text: '' }), b]) }}>
            <Plus className="h-3.5 w-3.5" />加一段
          </Button>
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-border bg-card px-5 py-3.5">
        <p className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground">
          {lines.length} 句，大约 {Math.floor(seconds / 60)} 分 {Math.round(seconds % 60)} 秒
          {spoken && fresh.size > 0 && `，${fresh.size} 句要重念`}
          {notes > 0 && `，${notes} 句让 AI 改`}
          {dirty && '，还没保存'}
        </p>
        {dirty && <Button size="sm" variant="ghost" disabled={saving} onClick={() => setRows(base.items.length ? base.items.map(row) : [blank()])}>不改了</Button>}
        {dirty && <Button size="sm" variant="outline" disabled={saving || !lines.length} onClick={() => void save(false)}>保存</Button>}
        {script.approved && !dirty ? (
          <span className="inline-flex items-center gap-1 text-xs text-primary"><Check className="h-3.5 w-3.5" />已定稿</span>
        ) : (
          notes === 0 && <Button size="sm" disabled={saving || !lines.length} onClick={() => void save(true)}>定稿</Button>
        )}
      </div>
    </div>
  )
}
