// Markdown 和「能直接编辑的页面内容」互相转换。只用文字节点拼，不会把文档里的 HTML 当真。
import { INLINE, parseMarkdown, type Block } from '@/lib/markdown'

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, ...children: (Node | string)[]) => {
  const el = document.createElement(tag)
  el.append(...children)
  return el
}

function inline(text: string): Node[] {
  const out: Node[] = []
  const plain = (s: string) =>
    s.split('\n').forEach((line, i) => {
      if (i) out.push(make('br'))
      if (line) out.push(document.createTextNode(line))
    })
  const link = (href: string, ...children: (Node | string)[]) => {
    const a = make('a', ...children)
    a.dataset.href = href
    if (/^(https?:\/\/|mailto:)/i.test(href)) a.href = href
    a.title = `${href}\n按住 ⌘ 或 Ctrl 点开`
    return a
  }
  let at = 0
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(at, m.index))
    at = m.index + m[0].length
    if (m[1]) out.push(document.createTextNode(m[1]))
    else if (m[2]) out.push(make('code', m[3].trim() || m[3]))
    else if (m[6] && m[4]) {
      // 图片整个当一块，不能改里面，存的时候原样写回去
      const local = m[6].startsWith('/') && !m[6].startsWith('//')
      const box = make('span')
      if (local) {
        const img = make('img')
        img.src = m[6]
        img.alt = m[5]
        box.append(img)
      } else box.append(m[5] || '图片')
      box.contentEditable = 'false'
      box.dataset.md = m[0]
      out.push(box)
    } else if (m[6]) out.push(link(m[6], ...inline(m[5])))
    else if (m[7]) out.push(link(m[7], m[7]))
    else if (m[8] || m[9]) out.push(make('strong', ...inline(m[8] || m[9])))
    else if (m[10]) out.push(make('del', ...inline(m[10])))
    else out.push(make('em', ...inline(m[11] || m[12])))
  }
  plain(text.slice(at))
  return out
}

const line = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string) => make(tag, ...(text ? inline(text) : [make('br')]))

function toNodes(blocks: Block[]): HTMLElement[] {
  return blocks.map((b) => {
    switch (b.type) {
      case 'heading':
        return line(`h${b.level}` as 'h1', b.text)
      case 'hr':
        return make('hr')
      case 'code': {
        const pre = make('pre', b.text || make('br'))
        if (b.lang) pre.dataset.lang = b.lang
        return pre
      }
      case 'quote':
        return make('blockquote', ...(b.blocks.length ? toNodes(b.blocks) : [line('p', '')]))
      case 'list': {
        const list = make(b.ordered ? 'ol' : 'ul')
        if (b.ordered && b.start !== 1) (list as HTMLOListElement).start = b.start
        for (const it of b.items) {
          const [first, ...rest] = it.blocks
          const li = first?.type === 'p' ? line('li', first.text) : make('li', ...toNodes(it.blocks))
          if (first?.type === 'p') li.append(...toNodes(rest))
          if (!it.blocks.length) li.append(make('br'))
          if (it.checked !== null) li.dataset.checked = String(it.checked)
          list.append(li)
        }
        return list
      }
      case 'table': {
        const cell = (tag: 'th' | 'td', text: string, k: number) => {
          const el = line(tag, text)
          if (b.align[k]) el.style.textAlign = b.align[k]
          return el
        }
        const row = (tag: 'th' | 'td', cells: string[]) => make('tr', ...b.head.map((_, k) => cell(tag, cells[k] || '', k)))
        return make('table', make('thead', row('th', b.head)), make('tbody', ...b.rows.map((r) => row('td', r))))
      }
      default:
        return line('p', b.text)
    }
  })
}

export const renderRich = (source: string) => toNodes(parseMarkdown(source))

// ---- 反过来 ----

type Mark = 'a' | 'del' | 'strong' | 'em'
interface Run {
  text: string // 已经转义好的
  href?: string
  marks: Partial<Record<Mark, string>>
}
const MARKS: Record<string, Mark> = { A: 'a', DEL: 'del', S: 'del', STRIKE: 'del', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em' }
const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'HR', 'TABLE', 'SECTION', 'ARTICLE'])

/** 打出来的字碰巧像 Markdown 记号，就转义，保证存完再打开还是这几个字 */
const escapeText = (s: string) =>
  s.replace(INLINE, (m: string, ...g: unknown[]) => (g[6] ? m : m.replace(/[\\`*_[\]~]/g, '\\$&')))

function runs(nodes: Iterable<Node>, marks: Run['marks'], out: Run[]) {
  for (const n of nodes) {
    if (n.nodeType === Node.TEXT_NODE) {
      const text = (n.nodeValue || '').replace(/\u200b/g, '').replace(/[\u00a0\n]/g, ' ')
      if (text) out.push({ text: marks.a ? text.replace(/[[\]]/g, '') : escapeText(text), marks })
    } else if (n instanceof HTMLElement) {
      if (n.dataset.md) out.push({ text: n.dataset.md, marks: {} })
      else if (n.tagName === 'BR') out.push({ text: '\n', marks: {} })
      else if (n.tagName === 'CODE') {
        const code = (n.textContent || '').replace(/\u200b/g, '').replace(/\s/g, ' ')
        const tick = '`'.repeat(Math.max(0, ...(code.match(/`+/g) || []).map((t) => t.length)) + 1)
        const pad = /^`|`$/.test(code) ? ' ' : ''
        if (code.trim()) out.push({ text: tick + pad + code + pad + tick, marks })
      } else {
        const mark = MARKS[n.tagName]
        const value = mark === 'a' ? n.dataset.href || n.getAttribute('href') || '' : '1'
        runs(n.childNodes, mark && value && !marks[mark] ? { ...marks, [mark]: value } : marks, out)
      }
    }
  }
  return out
}

function emit(list: Run[], done: Mark[] = []): string {
  let out = ''
  for (let i = 0; i < list.length; ) {
    // 覆盖得最长的那种写在最外面
    let best: Mark | null = null
    let end = i + 1
    for (const m of ['a', 'del', 'strong', 'em'] as Mark[]) {
      const v = list[i].marks[m]
      if (!v || done.includes(m)) continue
      let j = i + 1
      while (j < list.length && list[j].marks[m] === v) j++
      if (!best || j > end) [best, end] = [m, j]
    }
    if (!best) {
      out += list[i++].text
      continue
    }
    const inner = emit(list.slice(i, end), [...done, best])
    const [, before, text, after] = inner.match(/^(\s*)([\s\S]*?)(\s*)$/)!
    if (!text) out += inner
    else if (best === 'a') {
      const href = list[i].marks.a!
      const next = list[end]?.text[0]
      if (text === href) out += before + (!next || /[\s，。；、！？）」』】]/.test(next) ? href : `<${href}>`) + after
      else out += `${before}[${text.replace(/\n/g, ' ')}](${href.replace(/[\s()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)})${after}`
    } else {
      const sign = best === 'del' ? '~~' : best === 'strong' ? '**' : text.includes('*') ? '_' : '*'
      out += before + sign + text + sign + after
    }
    i = end
  }
  return out
}

const inlineText = (nodes: Iterable<Node>) =>
  emit(runs(nodes, {}, []))
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/^\n+|\n+$/g, '')

/** 行首像标题、列表、引用的，转义一下 */
const guardLines = (s: string) =>
  s
    .split('\n')
    .map((l) => (/^(#{1,6}(\s|$)|>|[-*+](\s|$)|`{3,}|~{3,}|([-*_])(\s*\4){2,}\s*$)/.test(l) ? `\\${l}` : l.replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2')))
    .join('\n')

const indent = (s: string, pad: string) => s.split('\n').map((l, i) => (i && l ? pad + l : l)).join('\n')

function listText(list: Element, flip: boolean): string {
  const ordered = list.tagName === 'OL'
  let n = ordered ? (list as HTMLOListElement).start || 1 : 0
  const items: string[] = []
  for (const li of list.children) {
    if (li.tagName === 'UL' || li.tagName === 'OL') {
      // 浏览器缩进时会把子列表直接放在列表里，归给上一条
      const nested = listText(li, false)
      const pad = ordered ? '   ' : '  '
      if (items.length) items[items.length - 1] += `\n${pad}${indent(nested, pad)}`
      else items.push(nested)
      continue
    }
    const mark = ordered ? `${n++}${flip ? ')' : '.'} ` : flip ? '* ' : '- '
    const checked = (li as HTMLElement).dataset.checked
    items.push(mark + (checked ? `[${checked === 'true' ? 'x' : ' '}] ` : '') + indent(blockText(li, true), ' '.repeat(mark.length)))
  }
  return items.join('\n')
}

function blockText(root: Element, tight = false): string {
  const out: { text: string; list: string }[] = []
  let loose: Node[] = []
  let flip = false
  const push = (text: string, list = '') => text && out.push({ text, list })
  const flush = () => {
    push(guardLines(inlineText(loose)))
    loose = []
  }
  const walk = (parent: Element) => {
    for (const n of parent.childNodes) {
      const el = n instanceof HTMLElement && BLOCK.has(n.tagName) ? n : null
      if (!el) {
        loose.push(n)
        continue
      }
      flush()
      const level = el.tagName.match(/^H([1-6])$/)?.[1]
      if (level) {
        const text = inlineText(el.childNodes).replace(/\n/g, ' ')
        push(text && `${'#'.repeat(Number(level))} ${text}`)
      } else if (el.tagName === 'HR') push('---')
      else if (el.tagName === 'PRE') {
        const copy = el.cloneNode(true) as HTMLElement
        copy.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
        const code = (copy.textContent || '').replace(/\u200b/g, '').replace(/\n$/, '')
        const fence = '`'.repeat(Math.max(2, ...(code.match(/`{3,}/g) || []).map((t) => t.length)) + 1)
        push(`${fence}${el.dataset.lang || ''}\n${code}\n${fence}`)
      } else if (el.tagName === 'BLOCKQUOTE') {
        const text = blockText(el)
        push(text && text.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n'))
      } else if (el.tagName === 'UL' || el.tagName === 'OL') {
        // 两个同类列表紧挨着，换个记号才不会并成一个
        flip = out.at(-1)?.list === el.tagName ? !flip : false
        push(listText(el, flip), el.tagName)
      } else if (el.tagName === 'TABLE') {
        const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children] as HTMLElement[])
        const cell = (c: HTMLElement) => inlineText(c.childNodes).replace(/\n/g, ' ').replace(/\|/g, '\\|')
        const row = (c: string[]) => `| ${c.join(' | ')} |`
        if (rows.length) push([row(rows[0].map(cell)), row(rows[0].map((c) => ({ center: ':---:', right: '---:' })[c.style.textAlign] || '---')), ...rows.slice(1).map((r) => row(r.map(cell)))].join('\n'))
      } else if ([...el.children].some((c) => BLOCK.has(c.tagName))) {
        walk(el)
        flush()
      } else push(guardLines(inlineText(el.childNodes)))
    }
  }
  walk(root)
  flush()
  return out.map((b, i) => (i ? (tight && b.list && i === 1 ? '\n' : '\n\n') : '') + b.text).join('')
}

export const serializeRich = (root: Element) => {
  const copy = root.cloneNode(true) as Element
  copy.normalize() // 浏览器会把一句话切成几段，先合起来再看要不要转义
  return blockText(copy)
}

/** 转过去再转回来一模一样，才敢让人在页面上直接改；不然用源码改，免得悄悄丢东西 */
export function canEditRich(source: string): boolean {
  const once = make('div', ...renderRich(source))
  const twice = make('div', ...renderRich(serializeRich(once)))
  return once.innerHTML === twice.innerHTML
}
