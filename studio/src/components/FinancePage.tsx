import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Loader2, Plus, Trash2, X } from 'lucide-react'
import type { HomeAccount } from '@/components/AccountHome'
import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/ui/date-input'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { formatYuan, loadFinance, removeFinance, saveFinance, total, type FinanceData, type FinanceDraft, type FinanceEntry, type FinanceType } from '@/lib/finance'
import { shiftMonth, toDateKey } from '@/lib/schedule'
import { cn } from '@/lib/utils'

const FIELD = 'mt-1 h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none'
const TYPE_LABEL: Record<FinanceType, string> = { expense: '支出', income: '收入' }
const BAR: Record<FinanceType, string> = { expense: 'bg-muted-foreground/60', income: 'bg-(--primary-ink)' }
const RANGES = [
  { id: 'month', label: '本月' },
  { id: 'year', label: '今年' },
  { id: 'all', label: '全部' },
] as const

const blank = (type: FinanceType = 'expense', date = toDateKey(new Date())): FinanceDraft => ({ id: '', date, type, amount: '', category: '', title: '' })

/** 记一笔和改一笔共用 */
function EntryForm({ account, data, initial, onSaved, onCancel }: { account: HomeAccount; data: FinanceData; initial: FinanceDraft; onSaved: (d: FinanceData) => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const patch = (p: Partial<FinanceDraft>) => setDraft((d) => ({ ...d, ...p }))
  // 以前用过的分类也列出来
  const categories = [...new Set([...data.categories[draft.type], ...data.entries.filter((e) => e.type === draft.type).map((e) => e.category)])]

  const run = async (job: () => Promise<FinanceData>) => {
    setBusy(true)
    setError('')
    try {
      onSaved(await job())
      if (!draft.id) setDraft(blank(draft.type, draft.date))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const same = !draft.id && data.entries.some((x) => x.date === draft.date && x.type === draft.type && x.title === draft.title.trim() && x.amount === Number(draft.amount))
    if (same && !window.confirm('已经记过一笔一样的了，还要再记一笔吗？')) return
    void run(() => saveFinance(account.id, draft, same))
  }

  return (
    <form onSubmit={submit} className="space-y-3 text-xs text-muted-foreground">
      <div role="group" aria-label="类型" className="inline-flex rounded-lg border border-border bg-muted/60 p-0.5">
        {(['expense', 'income'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={draft.type === t}
            onClick={() => patch({ type: t, category: '' })}
            className={cn('cursor-pointer rounded-md px-4 py-1.5 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', draft.type === t ? 'bg-background text-foreground shadow-sm' : 'hover:text-foreground')}
          >
            {TYPE_LABEL[t]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label>
          金额（元）
          <input required inputMode="decimal" value={draft.amount} onChange={(e) => patch({ amount: e.target.value })} placeholder="0.00" className={cn(FIELD, 'tabular-nums')} />
        </label>
        <div>
          日期
          <DateInput label="日期" value={draft.date} onChange={(date) => patch({ date })} className="mt-1 w-full" />
        </div>
        <label className="col-span-2">
          {draft.type === 'expense' ? '花在什么上' : '什么收入'}
          <input required value={draft.title} onChange={(e) => patch({ title: e.target.value })} placeholder={draft.type === 'expense' ? '比如：剪辑软件会员' : '比如：某品牌合作'} className={FIELD} />
        </label>
        <label>
          分类
          <Select
            label="分类"
            value={draft.category}
            options={[{ value: '', label: '不分类' }, ...categories.map((c) => ({ value: c, label: c }))]}
            onChange={(category) => patch({ category })}
            className="mt-1 w-full"
          />
        </label>
        <label>
          为哪个作品
          <Select
            label="为哪个作品"
            value={draft.post || ''}
            options={[
              { value: '', label: '不限' },
              ...(draft.post && !account.posts.some((p) => p.id === draft.post) ? [{ value: draft.post, label: draft.post }] : []),
              ...account.posts.map((p) => ({ value: p.id, label: p.title.startsWith(p.id) ? p.title : `${p.id} ${p.title}` })),
            ]}
            onChange={(post) => patch({ post })}
            className="mt-1 w-full"
          />
        </label>
        <label className="col-span-2">
          备注
          <input value={draft.note || ''} onChange={(e) => patch({ note: e.target.value })} className={FIELD} />
        </label>
      </div>
      {error && <p role="alert" className="text-red-500">{error}</p>}
      <div className="flex items-center gap-2">
        {draft.id && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => window.confirm(`删除「${initial.title}」${formatYuan(Number(initial.amount))}？`) && void run(() => removeFinance(account.id, draft.id))}
          >
            <Trash2 className="h-3.5 w-3.5" />
            删除
          </Button>
        )}
        {draft.id && <span className="flex-1" />}
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            取消
          </Button>
        )}
        <Button type="submit" size={draft.id ? 'sm' : 'default'} disabled={busy} className={cn(!draft.id && 'w-full')}>
          {!draft.id && <Plus className="h-4 w-4" />}
          {draft.id ? '保存' : '记一笔'}
        </Button>
      </div>
    </form>
  )
}

function Months({ entries }: { entries: FinanceEntry[] }) {
  const now = toDateKey(new Date()).slice(0, 7)
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(now, i - 5)).map((m) => {
    const own = entries.filter((e) => e.date.startsWith(m))
    return { m, expense: total(own, 'expense'), income: total(own, 'income') }
  })
  const max = Math.max(1, ...months.flatMap((x) => [x.expense, x.income]))
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">最近半年</h2>
        <div className="flex gap-3 text-[11px] text-muted-foreground">
          {(['expense', 'income'] as const).map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <span className={cn('h-2 w-2 rounded-sm', BAR[t])} />
              {TYPE_LABEL[t]}
            </span>
          ))}
        </div>
      </div>
      <ul className="mt-4 grid grid-cols-6 gap-2">
        {months.map((x) => {
          const text = `${Number(x.m.slice(5))} 月：支出 ${formatYuan(x.expense)}，收入 ${formatYuan(x.income)}`
          return (
            <li key={x.m} tabIndex={0} aria-label={text} className="group relative rounded-lg px-1 pt-1 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <div className="flex h-28 items-end justify-center gap-0.5 border-b border-border">
                {(['expense', 'income'] as const).map((t) => (
                  <span key={t} className={cn('w-4 rounded-t', BAR[t])} style={{ height: x[t] ? `${Math.max(2, (x[t] / max) * 100)}%` : 0 }} />
                ))}
              </div>
              <div className="py-1.5 text-center text-[11px] tabular-nums text-muted-foreground">{Number(x.m.slice(5))} 月</div>
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-[11px] shadow-lg group-hover:block group-focus-visible:block">
                <div>支出 <b className="tabular-nums">{formatYuan(x.expense)}</b></div>
                <div>收入 <b className="tabular-nums">{formatYuan(x.income)}</b></div>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function Categories({ entries, type }: { entries: FinanceEntry[]; type: FinanceType }) {
  const own = entries.filter((e) => e.type === type)
  const rows = [...new Set(own.map((e) => e.category))].map((c) => ({ c, sum: total(own.filter((e) => e.category === c), type) })).sort((a, b) => b.sum - a.sum)
  if (!rows.length) return null
  return (
    <div>
      <h3 className="text-xs text-muted-foreground">{type === 'expense' ? '钱花在哪' : '钱从哪来'}</h3>
      <ul className="mt-2 space-y-2">
        {rows.map((r) => (
          <li key={r.c} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-xs">
            <span className="truncate" title={r.c}>{r.c}</span>
            <span className={cn('h-3 rounded-r', BAR[type])} style={{ width: `${Math.max(1, (r.sum / rows[0].sum) * 100)}%` }} />
            <span className="font-medium tabular-nums">{formatYuan(r.sum)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function FinancePage({ account, onOpenPost }: { account: HomeAccount; onOpenPost: (postId: string) => void }) {
  const [data, setData] = useState<FinanceData | null>(null)
  const [error, setError] = useState('')
  const [range, setRange] = useState<(typeof RANGES)[number]['id']>('year')
  const [editing, setEditing] = useState<FinanceEntry | null>(null)

  const load = useCallback(
    () => loadFinance(account.id).then((d) => (setData(d), setError('')), (e) => setError(e instanceof Error ? e.message : String(e))),
    [account.id],
  )
  // AI 可能刚用命令行记了几笔：回到这个页面就重新读
  useEffect(() => {
    void load()
    window.addEventListener('focus', load)
    window.addEventListener('studio:refresh', load)
    return () => {
      window.removeEventListener('focus', load)
      window.removeEventListener('studio:refresh', load)
    }
  }, [load])
  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setEditing(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing])

  const today = toDateKey(new Date())
  const period = range === 'month' ? today.slice(0, 7) : range === 'year' ? today.slice(0, 4) : ''
  const shown = (data?.entries || []).filter((e) => e.date.startsWith(period))
  const expense = total(shown, 'expense')
  const income = total(shown, 'income')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">财务</h1>
          <p className="mt-1 text-sm text-muted-foreground">{account.name}花了多少、赚了多少。可以在这里填，也可以直接告诉 AI 让它记。</p>
        </div>
        <div role="group" aria-label="看哪段时间" className="inline-flex rounded-xl border border-border bg-muted/60 p-1">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={range === r.id}
              onClick={() => setRange(r.id)}
              className={cn('cursor-pointer rounded-lg px-4 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', range === r.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {error && <Card role="alert" className="p-4 text-sm text-red-500">{error}</Card>}
      {!data ? (
        !error && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label="正在读取账本" />
      ) : (
        <>
          <dl className="grid gap-4 sm:grid-cols-3">
            {[
              ['支出', expense],
              ['收入', income],
              ['结余', Math.round((income - expense) * 100) / 100],
            ].map(([label, value]) => (
              <Card key={label} className="p-5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{formatYuan(value as number)}</dd>
              </Card>
            ))}
          </dl>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="order-2 min-w-0 space-y-5 lg:order-1">
              {data.entries.length > 0 && <Months entries={data.entries} />}
              <Card className="p-5">
                <h2 className="text-sm font-semibold">
                  明细 <span className="font-normal text-muted-foreground">{shown.length}</span>
                </h2>
                {shown.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">{data.entries.length ? '这段时间没有记录。' : '还没有记过账。先记一笔，或者跟 AI 说「帮我记一笔」。'}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-border">
                    {shown.map((e) => (
                      <li key={e.id} className="flex items-center gap-2">
                        <button
                          type="button"
                          title="修改这一笔"
                          onClick={() => setEditing(e)}
                          className="-ml-2 flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{e.title}</span>
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                              <span className="tabular-nums">{e.date}</span> · {e.category}
                              {e.note && ` · ${e.note}`}
                            </span>
                          </span>
                          <span className={cn('shrink-0 text-sm font-semibold tabular-nums', e.type === 'income' && 'text-primary')}>
                            {e.type === 'income' ? '+' : '−'}
                            {formatYuan(e.amount)}
                          </span>
                        </button>
                        {e.post && account.posts.some((p) => p.id === e.post) && (
                          <button type="button" title="打开这个作品" onClick={() => onOpenPost(e.post!)} className="shrink-0 cursor-pointer rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground">
                            {e.post}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
            <div className="order-1 space-y-5 lg:order-2">
              <Card className="p-5">
                <EntryForm account={account} data={data} initial={blank()} onSaved={setData} />
              </Card>
              {shown.length > 0 && (
                <Card className="space-y-5 p-5">
                  <Categories entries={shown} type="expense" />
                  <Categories entries={shown} type="income" />
                </Card>
              )}
            </div>
          </div>
        </>
      )}

      {editing && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && setEditing(null)}>
          <div role="dialog" aria-modal="true" aria-label="修改这一笔" className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">修改这一笔</h2>
              <Button type="button" variant="ghost" size="icon" title="关闭" onClick={() => setEditing(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <EntryForm
              account={account}
              data={data}
              initial={{ ...editing, amount: String(editing.amount), category: editing.category }}
              onSaved={(d) => {
                setData(d)
                setEditing(null)
              }}
              onCancel={() => setEditing(null)}
            />
          </div>
        </div>
      )}
    </div>
  )
}
