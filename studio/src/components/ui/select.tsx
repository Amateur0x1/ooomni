import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { usePopover } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface SelectOption<T extends string = string> {
  value: T
  label: string
  icon?: ReactNode
}

/** 下拉选择。列表用 popover 显示在最上层，放在弹窗里也不会被挡住或裁掉。 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled = false,
  className,
}: {
  value: T
  options: SelectOption<T>[]
  onChange: (value: T) => void
  label: string // 读屏念的名字
  disabled?: boolean
  className?: string
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const typed = useRef({ text: '', at: 0 })
  const selected = options.findIndex((o) => o.value === value)
  const current = options[selected]

  const show = () => {
    setActive(Math.max(0, selected))
    setOpen(true)
  }
  const pick = (i: number) => {
    setOpen(false)
    if (options[i] && options[i].value !== value) onChange(options[i].value)
  }

  usePopover(open, () => setOpen(false), trigger, list, { fit: true })

  const move = (i: number) => {
    const next = Math.max(0, Math.min(options.length - 1, i))
    setActive(next)
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Tab') return setOpen(false)
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (!open) {
      if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) return
      e.preventDefault()
      return show()
    }
    if (e.key === 'Escape') {
      // 只收起下拉，不连外面的弹窗一起关
      e.nativeEvent.stopPropagation()
      setOpen(false)
    } else if (e.key === 'ArrowDown') move(active + 1)
    else if (e.key === 'ArrowUp') move(active - 1)
    else if (e.key === 'Home') move(0)
    else if (e.key === 'End') move(options.length - 1)
    else if (e.key === 'Enter' || e.key === ' ') pick(active)
    else if (e.key.length === 1) {
      // 打字直接跳到开头相同的那项
      const now = Date.now()
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now }
      const hit = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text))
      if (hit >= 0) move(hit)
    } else return
    e.preventDefault()
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={cn(
          'flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 text-left text-sm text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          open && 'border-primary/60',
          className,
        )}
      >
        {current?.icon}
        <span className="min-w-0 flex-1 truncate">{current?.label ?? '请选择'}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div
          ref={list}
          id={id}
          popover="manual"
          role="listbox"
          aria-label={label}
          // 外面常包着 <label>，不拦住的话点选项会再点一次按钮
          onClick={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          style={{ position: 'fixed', inset: 'auto', margin: 0 }}
          className="max-w-80 overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover p-1 text-sm text-foreground shadow-xl"
        >
          {options.map((o, i) => (
            <div
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === selected}
              onPointerMove={() => i !== active && setActive(i)}
              onClick={() => pick(i)}
              className={cn('flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2', i === active && 'bg-accent', i === selected && 'font-medium')}
            >
              {o.icon}
              <span className="min-w-0 flex-1 truncate" title={o.label}>{o.label}</span>
              <Check className={cn('h-3.5 w-3.5 shrink-0 text-primary', i !== selected && 'invisible')} />
            </div>
          ))}
        </div>
      )}
    </>
  )
}
