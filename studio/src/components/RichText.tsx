import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Bold, Code2, Heading2, Heading3, Italic, Link2, List, ListChecks, ListOrdered, Quote } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { renderRich, serializeRich } from '@/lib/richText'
import { cn } from '@/lib/utils'

const cmd = (name: string, value?: string) => document.execCommand(name, false, value)
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const BLOCKS = 'li,p,h1,h2,h3,h4,h5,h6,pre,td,th,blockquote,div'

/** 直接在排好版的内容里写，存出来是 Markdown。打字、撤销、输入法都交给浏览器。 */
export function RichText({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (markdown: string) => void; placeholder: string; autoFocus?: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const sent = useRef<string | null>(null)
  const [empty, setEmpty] = useState(!value.trim())
  const [on, setOn] = useState<Record<string, boolean>>({})
  const [link, setLink] = useState<{ range: Range; url: string } | null>(null)

  /** 正在写的那一段 */
  const blockNow = () => {
    const n = window.getSelection()?.anchorNode
    const el = n instanceof Element ? n : n?.parentElement
    const b = el?.closest<HTMLElement>(BLOCKS)
    return b && b !== root.current && root.current?.contains(b) ? b : null
  }

  useLayoutEffect(() => {
    const el = root.current!
    if (sent.current === value) return
    sent.current = value
    el.replaceChildren(...renderRich(value))
    tidy()
  }, [value])
  useEffect(() => {
    cmd('defaultParagraphSeparator', 'p')
    if (autoFocus) root.current?.focus()
  }, [autoFocus])
  useEffect(() => {
    const look = () => {
      const s = window.getSelection()
      if (!s?.anchorNode || !root.current?.contains(s.anchorNode)) return setOn((o) => (Object.values(o).some(Boolean) ? {} : o))
      const el = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode.parentElement
      const li = el?.closest('li')
      const todo = Boolean(li?.dataset.checked)
      const heading = Boolean(el?.closest('h1,h2,h3,h4,h5,h6'))
      setOn({
        h2: Boolean(el?.closest('h2')),
        h3: Boolean(el?.closest('h3')),
        bold: !heading && document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        code: Boolean(el?.closest('code')),
        ul: li?.parentElement?.tagName === 'UL' && !todo,
        ol: li?.parentElement?.tagName === 'OL' && !todo,
        todo,
        quote: Boolean(el?.closest('blockquote')),
        link: Boolean(el?.closest('a')),
      })
    }
    document.addEventListener('selectionchange', look)
    return () => document.removeEventListener('selectionchange', look)
  }, [])

  /** 表格、代码块后面总留一行，不然光标出不来 */
  function tidy() {
    const el = root.current!
    const last = el.lastElementChild
    if (!last || ['PRE', 'TABLE', 'HR'].includes(last.tagName)) {
      const p = document.createElement('p')
      p.append(document.createElement('br'))
      el.append(p)
    }
    setEmpty(el.children.length === 1 && el.firstElementChild!.tagName === 'P' && !el.textContent && !el.querySelector('img'))
  }
  function changed() {
    const el = root.current!
    if (el.firstChild && !el.firstElementChild) cmd('formatBlock', 'p')
    tidy()
    const next = serializeRich(el)
    if (next === sent.current) return
    sent.current = next
    onChange(next)
  }

  const select = (from: Node, a: number, to: Node, b: number) => {
    const r = document.createRange()
    r.setStart(from, a)
    r.setEnd(to, b)
    const s = window.getSelection()!
    s.removeAllRanges()
    s.addRange(r)
  }
  /** 从这一段开头到光标的字；选中它们，好删掉记号 */
  const head = (b: HTMLElement) => {
    const s = window.getSelection()!
    const r = document.createRange()
    r.setStart(b, 0)
    r.setEnd(s.anchorNode!, s.anchorOffset)
    return { text: r.toString().replace(/\u00a0/g, ' '), remove: () => (select(b, 0, s.anchorNode!, s.anchorOffset), cmd('delete')) }
  }
  const items = () => {
    const s = window.getSelection()!
    const hit = [...root.current!.querySelectorAll('li')].filter((li) => s.containsNode(li, true) && ![...li.querySelectorAll('li')].some((c) => s.containsNode(c, true)))
    return hit.length ? hit : [blockNow()?.closest('li')].filter((x): x is HTMLLIElement => Boolean(x))
  }

  const heading = (tag: 'h2' | 'h3') => {
    const li = blockNow()?.closest('li')
    if (li) cmd(li.parentElement!.tagName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList')
    cmd('formatBlock', blockNow()?.closest(tag) ? 'p' : tag)
  }
  const list = (kind: 'ul' | 'ol' | 'todo') => {
    if (blockNow()?.matches('h1,h2,h3,h4,h5,h6,pre')) cmd('formatBlock', 'p')
    const li = blockNow()?.closest('li')
    const now = !li ? '' : li.dataset.checked ? 'todo' : li.parentElement!.tagName.toLowerCase()
    if (now === kind) {
      items().forEach((i) => delete i.dataset.checked)
      return void cmd(kind === 'ol' ? 'insertOrderedList' : 'insertUnorderedList')
    }
    const tag = kind === 'ol' ? 'OL' : 'UL'
    if (li?.parentElement?.tagName !== tag) cmd(kind === 'ol' ? 'insertOrderedList' : 'insertUnorderedList')
    items().forEach((i) => (kind === 'todo' ? (i.dataset.checked = 'false') : delete i.dataset.checked))
  }
  const quote = () => void cmd(blockNow()?.closest('blockquote') ? 'outdent' : 'indent')
  const code = () => {
    const s = window.getSelection()!
    const inside = (s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement)?.closest('code')
    if (inside) {
      select(inside, 0, inside, inside.childNodes.length)
      const text = inside.textContent || ''
      select(inside.parentNode!, [...inside.parentNode!.childNodes].indexOf(inside), inside.parentNode!, [...inside.parentNode!.childNodes].indexOf(inside) + 1)
      return void cmd('insertText', text)
    }
    if (!s.isCollapsed) cmd('insertHTML', `<code>${esc(s.toString())}</code>\u200b`)
  }
  const openLink = () => {
    const s = window.getSelection()
    if (!s?.rangeCount || !root.current?.contains(s.anchorNode)) return
    const a = (s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement)?.closest('a')
    if (a) select(a, 0, a, a.childNodes.length)
    setLink({ range: s.getRangeAt(0).cloneRange(), url: a?.dataset.href || '' })
  }
  const saveLink = (e: FormEvent) => {
    e.preventDefault()
    if (!link) return
    const raw = link.url.trim()
    const url = !raw || /^(https?:\/\/|mailto:|\/)/i.test(raw) ? raw : `https://${raw}`
    root.current!.focus()
    select(link.range.startContainer, link.range.startOffset, link.range.endContainer, link.range.endOffset)
    const text = window.getSelection()!.toString()
    if (url) cmd('insertHTML', `<a href="${esc(url)}" data-href="${esc(url)}">${esc(text || url)}</a>\u200b`)
    else cmd('unlink')
    setLink(null)
    changed()
  }

  const TOOLS = [
    { key: 'h2', label: '标题', icon: Heading2, run: () => heading('h2') },
    { key: 'h3', label: '小标题', icon: Heading3, run: () => heading('h3') },
    { key: 'bold', label: '加粗', icon: Bold, run: () => cmd('bold') },
    { key: 'italic', label: '斜体', icon: Italic, run: () => cmd('italic') },
    { key: 'code', label: '代码', icon: Code2, run: code },
    { key: 'ul', label: '列表', icon: List, run: () => list('ul') },
    { key: 'ol', label: '编号', icon: ListOrdered, run: () => list('ol') },
    { key: 'todo', label: '待办', icon: ListChecks, run: () => list('todo') },
    { key: 'quote', label: '引用', icon: Quote, run: quote },
    { key: 'link', label: '链接', icon: Link2, run: openLink },
  ]

  /** 打「## 」「- 」「**粗**」这些，当场变成对应的样子 */
  const rules = (data: string | null) => {
    const s = window.getSelection()!
    const b = blockNow()
    if (!b || !s.isCollapsed || !s.anchorNode || b.closest('pre')) return
    if (data === ' ' || data === '\u00a0') {
      const { text, remove } = head(b)
      const todo = text.match(/^(?:[-*+] )?\[([ xX]?)\] $/)
      if (todo && b.matches('p,div,li')) {
        remove()
        list('todo')
        if (todo[1].trim()) items().forEach((i) => (i.dataset.checked = 'true'))
      } else if (b.matches('p,div')) {
        const h = text.match(/^(#{1,6}) $/)
        if (h) (remove(), cmd('formatBlock', `h${h[1].length}`))
        else if (/^[-*+] $/.test(text)) (remove(), list('ul'))
        else if (/^1[.)] $/.test(text)) (remove(), list('ol'))
        else if (text === '> ') (remove(), quote())
      }
      return
    }
    if (data === '-' && b.matches('p,div') && b.textContent === '---') {
      head(b).remove()
      cmd('insertHTML', '<hr><p><br></p>')
      return
    }
    const n = s.anchorNode
    if (n.nodeType !== Node.TEXT_NODE || n.parentElement?.closest('code') || !data || !'*`~'.includes(data.slice(-1))) return
    const before = n.nodeValue!.slice(0, s.anchorOffset)
    for (const [re, tag] of [
      [/\*\*([^\s*](?:[^*]*[^\s*])?)\*\*$/, 'strong'],
      [/(?<!\*)\*([^\s*](?:[^*]*[^\s*])?)\*$/, 'em'],
      [/~~([^\s~](?:[^~]*[^\s~])?)~~$/, 'del'],
      [/`([^`]+)`$/, 'code'],
    ] as const) {
      const m = before.match(re)
      if (!m) continue
      select(n, before.length - m[0].length, n, before.length)
      cmd('insertHTML', `<${tag}>${esc(m[1])}</${tag}>\u200b`)
      return
    }
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    const b = blockNow()
    const s = window.getSelection()!
    const mod = e.metaKey || e.ctrlKey
    if (mod && e.key.toLowerCase() === 'u') return e.preventDefault() // Markdown 没有下划线
    if (mod && e.key.toLowerCase() === 'k') return e.preventDefault(), openLink()
    if (!b || mod || e.altKey) return
    if (e.key === 'Tab') {
      if (b.closest('li')) {
        e.preventDefault()
        cmd(e.shiftKey ? 'outdent' : 'indent')
      } else if (b.matches('td,th')) {
        const all = [...b.closest('table')!.querySelectorAll('td,th')]
        const next = all[all.indexOf(b) + (e.shiftKey ? -1 : 1)]
        if (!next) return
        e.preventDefault()
        select(next, 0, next, next.childNodes.length)
      }
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      if (b.matches('td,th')) return e.preventDefault()
      if (b.matches('pre')) {
        e.preventDefault()
        const { text } = head(b)
        // 最后连着两个空行就走出代码块
        if (/\n\n$/.test(text) && text.trimEnd() === (b.textContent || '').trimEnd()) {
          cmd('delete')
          const p = b.nextElementSibling
          if (p) select(p, 0, p, 0)
          return
        }
        return void cmd('insertLineBreak')
      }
      const fence = b.matches('p,div') && (b.textContent || '').match(/^```(\w*)$/)
      if (fence) {
        e.preventDefault()
        head(b).remove()
        cmd('formatBlock', 'pre')
        const pre = blockNow()?.closest('pre')
        if (pre && fence[1]) pre.dataset.lang = fence[1]
        return
      }
      if (b.matches('p,div,blockquote') && b.closest('blockquote') && !(b.textContent || '').trim()) {
        e.preventDefault()
        return void cmd('outdent')
      }
      const li = b.closest('li')
      if (li?.dataset.checked === 'true')
        queueMicrotask(() => {
          // 打过勾的那条按回车，新的一条是没打勾的
          setTimeout(() => {
            const next = blockNow()?.closest('li')
            if (next && next !== li) (next.dataset.checked = 'false', changed())
          })
        })
      return
    }
    if (e.key === 'Backspace' && s.isCollapsed && head(b).text === '') {
      if (b.matches('h1,h2,h3,h4,h5,h6,pre')) {
        e.preventDefault()
        cmd('formatBlock', 'p')
      } else if (b.closest('li')?.dataset.checked) {
        e.preventDefault()
        delete b.closest('li')!.dataset.checked
        changed()
      }
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-3 py-2 pr-28">
        {TOOLS.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-label={t.label}
            aria-pressed={Boolean(on[t.key])}
            title={t.label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (t.key !== 'link' && !root.current?.contains(window.getSelection()?.anchorNode || null)) root.current?.focus()
              t.run()
              if (t.key !== 'link') changed()
            }}
            className={cn(
              'cursor-pointer rounded-md p-1.5 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              on[t.key] ? 'bg-accent text-primary' : 'text-muted-foreground',
            )}
          >
            <t.icon className="h-4 w-4" />
          </button>
        ))}
      </div>
      {link && (
        <form onSubmit={saveLink} className="flex gap-2 border-b border-border px-3 py-2">
          <input
            autoFocus
            value={link.url}
            aria-label="链接网址"
            placeholder="粘贴网址，按回车"
            onChange={(e) => setLink({ ...link, url: e.target.value })}
            onKeyDown={(e) => e.key === 'Escape' && (e.preventDefault(), setLink(null), root.current?.focus())}
            className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
          />
          <Button type="submit" size="sm">{link.url.trim() ? '好' : '去掉链接'}</Button>
        </form>
      )}
      <div
        ref={root}
        data-doc-preview
        role="textbox"
        aria-multiline="true"
        aria-label="内容"
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        data-placeholder={empty ? placeholder : undefined}
        className="rich min-h-[55vh] p-5 focus:outline-none"
        onInput={(e) => {
          const ev = e.nativeEvent as InputEvent
          if (ev.isComposing) return
          if (ev.inputType === 'insertText') rules(ev.data)
          changed()
        }}
        onCompositionEnd={(e) => {
          rules(e.data)
          changed()
        }}
        onKeyDown={onKeyDown}
        onPaste={(e) => {
          // 只要文字：别的网页的颜色字号不带进来，粘进来的 Markdown 直接排好
          e.preventDefault()
          const text = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
          const b = blockNow()
          const nodes = renderRich(text)
          if (b?.matches('pre')) cmd('insertText', text)
          else if (b?.matches('td,th')) cmd('insertText', text.replace(/\s+/g, ' '))
          else if (nodes.length === 1 && nodes[0].tagName === 'P') cmd('insertHTML', nodes[0].innerHTML)
          else {
            const box = document.createElement('div')
            box.append(...nodes)
            cmd('insertHTML', box.innerHTML)
          }
          changed()
        }}
        onDrop={(e) => e.preventDefault()}
        onClick={(e) => {
          const t = e.target as HTMLElement
          const a = t.closest('a')
          if (a?.href && (e.metaKey || e.ctrlKey)) return void window.open(a.href, '_blank', 'noopener')
          // 点待办前面的方框
          if (t.matches('li[data-checked]') && e.clientX < t.getBoundingClientRect().left) {
            t.dataset.checked = String(t.dataset.checked !== 'true')
            changed()
          }
        }}
      />
    </>
  )
}
