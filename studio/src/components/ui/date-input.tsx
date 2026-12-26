import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { usePopover } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

const pad = (n: number) => String(n).padStart(2, '0')
const toText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const toDate = (s: string) => {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}
const plusDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
/** 换月时日子不够就停在月底，1 月 31 日的下个月是 2 月 28 日 */
const plusMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate()))
const WEEK = ['一', '二', '三', '四', '五', '六', '日']

/** 时间，24 小时制。写 9、930、9:30 都认。 */
export function TimeInput({ value, onChange, label, className }: { value: string; onChange: (value: string) => void; label: string; className?: string }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const read = (s: string) => {
    const m = s.trim().replace('：', ':').match(/^(\d{1,2}):?(\d{2})?$/)
    return m && Number(m[1]) < 24 && Number(m[2] || 0) < 60 ? `${pad(Number(m[1]))}:${m[2] || '00'}` : ''
  }
  const commit = () => {
    const next = read(text)
    setText(next || value)
    if (next && next !== value) onChange(next)
  }
  return (
    <input
      value={text}
      inputMode="numeric"
      aria-label={label}
      placeholder="19:00"
      onChange={(e) => {
        setText(e.target.value)
        // 写完整了就算数，不用等离开输入框
        if (/^\d{2}[:：]\d{2}$/.test(e.target.value) && read(e.target.value)) onChange(read(e.target.value))
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
        const step = e.key === 'ArrowUp' ? 30 : e.key === 'ArrowDown' ? -30 : 0
        const now = step && read(text)
        if (!now) return
        e.preventDefault()
        const t = (Number(now.slice(0, 2)) * 60 + Number(now.slice(3)) + step + 1440) % 1440
        onChange(`${pad(Math.floor(t / 60))}:${pad(t % 60)}`)
      }}
      className={cn('h-9 rounded-lg border border-border bg-background px-3 text-sm tabular-nums text-foreground focus:border-primary focus:outline-none', className)}
    />
  )
}

/** 选日期。值是 2026-12-26；带时间时是 2026-12-26T19:00。 */
export function DateInput({
  value,
  onChange,
  label,
  withTime = false,
  clearable = false,
  disabled = false,
  className,
}: {
  value: string
  onChange: (value: string) => void
  label: string // 读屏念的名字
  withTime?: boolean
  clearable?: boolean
  disabled?: boolean
  className?: string
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(() => toDate(value) || new Date())
  const [months, setMonths] = useState(false) // 正在挑月份
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  usePopover(open, () => setOpen(false), trigger, panel, { maxHeight: 420 })

  const day = value.slice(0, 10)
  const time = value.slice(11, 16) || '19:00'
  const today = toText(new Date())
  const picked = toDate(value)
  const first = new Date(active.getFullYear(), active.getMonth(), 1)
  const start = plusDays(first, -((first.getDay() + 6) % 7))

  const show = () => {
    setActive(picked || new Date())
    setMonths(false)
    setOpen(true)
  }
  const pick = (d: Date) => {
    const next = toText(d) + (withTime ? `T${time}` : '')
    setActive(d)
    if (!withTime) setOpen(false)
    if (next !== value) onChange(next)
  }
  const clear = () => {
    setOpen(false)
    if (value) onChange('')
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (open && e.key === 'Escape') {
      // 只收起日历，不连外面的弹窗一起关
      e.preventDefault()
      e.nativeEvent.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
      return
    }
    if (e.target !== trigger.current || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Tab') return withTime ? undefined : setOpen(false)
    if (!open) {
      if (e.key !== 'ArrowDown') return // 回车和空格由按钮自己处理
      e.preventDefault()
      return show()
    }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (step) setActive(months ? plusMonths(active, Math.abs(step) === 7 ? Math.sign(step) * 3 : step) : plusDays(active, step))
    else if (e.key === 'PageUp') setActive(plusMonths(active, months ? -12 : -1))
    else if (e.key === 'PageDown') setActive(plusMonths(active, months ? 12 : 1))
    else if (e.key === 'Enter' || e.key === ' ') months ? setMonths(false) : pick(active)
    else return
    e.preventDefault()
  }

  const text = picked
    ? `${picked.getFullYear() === new Date().getFullYear() ? '' : `${picked.getFullYear()}年`}${picked.getMonth() + 1}月${picked.getDate()}日 周${WEEK[(picked.getDay() + 6) % 7]}${withTime ? ` ${time}` : ''}`
    : '选日期'
  const NAV = 'flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground'

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={`${label}：${text}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={cn(
          'flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 text-left text-sm text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          open && 'border-primary/60',
          className,
        )}
      >
        <CalendarDays className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className={cn('min-w-0 flex-1 truncate tabular-nums', !picked && 'text-muted-foreground')}>{text}</span>
      </button>
      {open && (
        <div
          ref={panel}
          id={id}
          popover="manual"
          role="dialog"
          aria-label={label}
          onKeyDown={onKeyDown}
          // 外面常包着 <label>，不拦住的话点日子会再点一次按钮
          onClick={(e) => e.preventDefault()}
          onMouseDown={(e) => !(e.target instanceof HTMLInputElement) && e.preventDefault()}
          style={{ position: 'fixed', inset: 'auto', margin: 0 }}
          className="w-72 overflow-y-auto rounded-xl border border-border bg-popover p-3 text-sm text-foreground shadow-xl"
        >
          <div className="mb-2 flex items-center">
            <button type="button" tabIndex={-1} aria-expanded={months} onClick={() => setMonths(!months)} className="mr-auto flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 font-medium tabular-nums hover:bg-accent">
              {active.getFullYear()}年{!months && `${active.getMonth() + 1}月`}
              <ChevronDown className={cn('h-3.5 w-3.5 text-muted-foreground transition-transform', months && 'rotate-180')} />
            </button>
            <button type="button" tabIndex={-1} aria-label={months ? '上一年' : '上个月'} onClick={() => setActive(plusMonths(active, months ? -12 : -1))} className={NAV}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" tabIndex={-1} aria-label={months ? '下一年' : '下个月'} onClick={() => setActive(plusMonths(active, months ? 12 : 1))} className={NAV}>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {months ? (
            <div className="grid h-[15.25rem] grid-cols-3 gap-1">
              {Array.from({ length: 12 }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    setActive(plusMonths(active, i - active.getMonth()))
                    setMonths(false)
                  }}
                  className={cn('cursor-pointer rounded-lg tabular-nums hover:bg-accent', i === active.getMonth() && 'bg-accent font-medium')}
                >
                  {i + 1}月
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {WEEK.map((w) => (
                <span key={w} className="py-1 text-xs text-muted-foreground">{w}</span>
              ))}
              {Array.from({ length: 42 }, (_, i) => {
                const d = plusDays(start, i)
                const t = toText(d)
                return (
                  <button
                    key={t}
                    type="button"
                    tabIndex={-1}
                    aria-label={`${d.getMonth() + 1}月${d.getDate()}日`}
                    aria-pressed={t === day}
                    aria-current={t === today ? 'date' : undefined}
                    onClick={() => pick(d)}
                    className={cn(
                      'relative h-8 cursor-pointer rounded-lg tabular-nums hover:bg-accent',
                      d.getMonth() !== active.getMonth() && 'text-muted-foreground/50',
                      t === toText(active) && 'ring-1 ring-inset ring-border',
                      t === today && 'font-semibold text-(--primary-ink)',
                      t === day && 'bg-primary font-semibold text-primary-foreground hover:bg-primary',
                    )}
                  >
                    {d.getDate()}
                  </button>
                )
              })}
            </div>
          )}
          <div className="mt-2 flex items-center gap-2 border-t border-border pt-2 text-xs">
            {withTime && <TimeInput value={time} label="时间" onChange={(t) => onChange(`${day || toText(active)}T${t}`)} className="h-8 w-20 px-2.5 text-xs" />}
            {clearable && value && (
              <button type="button" tabIndex={-1} onClick={clear} className="cursor-pointer rounded-md px-2 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
                清除
              </button>
            )}
            <button type="button" tabIndex={-1} onClick={() => pick(new Date())} className="ml-auto cursor-pointer rounded-md px-2 py-1.5 font-medium text-(--primary-ink) hover:bg-accent">
              今天
            </button>
          </div>
        </div>
      )}
    </>
  )
}
