import { useState, type FormEvent, type ReactNode } from 'react'
import { Check, Copy, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export interface DocRow {
  id: string
  title: string
  intro?: string
  side?: ReactNode // 右边的小字：日期、平台、系列
}

/** 「灵感与选题」和「调研」共用的列表页：写个标题就添加并打开，下面一行一条 */
export function DocListPage({
  title,
  subtitle,
  askLabel,
  askText,
  placeholder,
  onAdd,
  filters,
  filter,
  onFilter,
  rows,
  onOpen,
  empty,
}: {
  title: string
  subtitle: string
  askLabel: string
  askText: string
  placeholder: string
  onAdd: (title: string) => Promise<void>
  filters: { id: string; label: string; count: number }[]
  filter: string
  onFilter: (id: string) => void
  rows: DocRow[]
  onOpen: (id: string) => void
  empty: string
}) {
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || !draft.trim()) return
    setBusy(true)
    setError('')
    try {
      await onAdd(draft.trim())
      setDraft('')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(askText)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('没能复制，点一下页面再试')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <Button variant="outline" onClick={() => void copy()}>
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? '已复制，发给 AI 就行' : askLabel}
        </Button>
      </div>

      <Card className="p-5">
        <form onSubmit={add} className="flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={`添加${title}`}
            placeholder={placeholder}
            maxLength={200}
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          <Button type="submit" disabled={busy || !draft.trim()}>
            <Plus className="h-4 w-4" />
            添加
          </Button>
        </form>
        {error && <p role="alert" className="mt-2 text-xs text-red-500">{error}</p>}
        {filters.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label="筛选">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => onFilter(f.id)}
                className={cn(
                  'cursor-pointer rounded-lg px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  filter === f.id ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {f.label} <span className="tabular-nums text-muted-foreground">{f.count}</span>
              </button>
            ))}
          </div>
        )}
        {rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => onOpen(r.id)}
                  className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-start gap-3 rounded-lg px-2 py-3 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-snug">{r.title}</span>
                    {r.intro && <span className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{r.intro}</span>}
                  </span>
                  {r.side && <span className="flex shrink-0 items-center gap-3 text-xs tabular-nums text-muted-foreground">{r.side}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
