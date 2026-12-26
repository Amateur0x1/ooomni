// 把 Markdown 拆成块。只做我们文档里会用到的：标题、段落、列表（可嵌套、待办）、表格、代码块、引用、分隔线。

export interface ListItem {
  checked: boolean | null
  blocks: Block[]
}
export type Align = 'left' | 'center' | 'right' | undefined
export type Block =
  | { type: 'p'; text: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'code'; lang: string; text: string }
  | { type: 'hr' }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { type: 'table'; head: string[]; align: Align[]; rows: string[][] }

/** 行内写法：转义、代码、图片和链接、网址、粗体、删除线、斜体 */
export const INLINE =
  /\\([\\`*_{}[\]()#+\-.!|~<>])|(`+)([\s\S]*?[^`])\2(?!`)|(!?)\[([^\]\n]*)\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^"'\n]*["'])?\s*\)|<?(https?:\/\/[^\s<>()，。；、！？）」』】]+)>?|\*\*(?=\S)([\s\S]*?\S)\*\*(?!\*)|(?<![A-Za-z0-9_])__(?=\S)([\s\S]*?\S)__(?![A-Za-z0-9_])|~~(?=\S)([\s\S]*?\S)~~|\*(?![\s*])([^*]*[^\s*])\*(?!\*)|(?<![A-Za-z0-9_])_(?![\s_])([^_]*[^\s_])_(?![A-Za-z0-9_])/g

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`]*)$/
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/
const HR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/
const QUOTE = /^ {0,3}> ?/
const MARKER = /^(\s*)([-*+]|\d{1,9}[.)])(\s+|$)/
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

const indentOf = (s: string) => s.length - s.trimStart().length

/** 竖线分格；\| 和行内代码里的竖线不算 */
function cells(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let code = false
  const s = line.trim().replace(/^\|/, '')
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '|'
      i += 1
    } else if (s[i] === '|' && !code) {
      out.push(cur.trim())
      cur = ''
    } else {
      if (s[i] === '`') code = !code && s.indexOf('`', i + 1) > 0
      cur += s[i]
    }
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

const isTable = (lines: string[], i: number) =>
  lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_RULE.test(lines[i + 1]) && cells(lines[i]).length === cells(lines[i + 1]).length

const startsBlock = (lines: string[], i: number) =>
  FENCE.test(lines[i]) || HEADING.test(lines[i]) || HR.test(lines[i]) || QUOTE.test(lines[i]) || MARKER.test(lines[i]) || isTable(lines, i)

export function parseMarkdown(source: string): Block[] {
  return parse(source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), 0)
}

function parse(lines: string[], depth: number): Block[] {
  // 套得太深的就当普通文字，免得坏文档卡住页面
  if (depth > 20) return [{ type: 'p', text: lines.join('\n') }]
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i += 1
      continue
    }
    const fence = line.match(FENCE)
    if (fence) {
      const pad = indentOf(line)
      const body: string[] = []
      i += 1
      while (i < lines.length && !(lines[i].trim().startsWith(fence[1]) && !lines[i].trim().replaceAll(fence[1][0], ''))) {
        body.push(lines[i].slice(Math.min(pad, indentOf(lines[i]))))
        i += 1
      }
      i += 1
      blocks.push({ type: 'code', lang: fence[2].trim(), text: body.join('\n') })
      continue
    }
    const heading = line.match(HEADING)
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] || '' })
      i += 1
      continue
    }
    if (HR.test(line)) {
      blocks.push({ type: 'hr' })
      i += 1
      continue
    }
    if (QUOTE.test(line)) {
      const body: string[] = []
      while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].replace(QUOTE, ''))
      blocks.push({ type: 'quote', blocks: parse(body, depth + 1) })
      continue
    }
    if (isTable(lines, i)) {
      const head = cells(line)
      const align = cells(lines[i + 1]).map((c): Align => (c.endsWith(':') ? (c.startsWith(':') ? 'center' : 'right') : undefined))
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(cells(lines[i++]))
      blocks.push({ type: 'table', head, align, rows })
      continue
    }
    const marker = line.match(MARKER)
    if (marker) {
      const base = marker[1].length
      const kind = (m: string) => (/\d/.test(m) ? m.slice(-1) : m)
      const items: ListItem[] = []
      while (i < lines.length) {
        const m = lines[i].match(MARKER)
        if (!m || m[1].length < base || m[1].length > base + 1 || kind(m[2]) !== kind(marker[2]) || HR.test(lines[i])) break
        const content = m[1].length + m[2].length + 1
        const body = [lines[i].slice(m[0].length)]
        i += 1
        while (i < lines.length) {
          if (!lines[i].trim()) {
            // 空行之后还缩进着，才算这一条的内容
            let next = i + 1
            while (next < lines.length && !lines[next].trim()) next += 1
            if (next >= lines.length || indentOf(lines[next]) <= base + 1) break
          } else if (indentOf(lines[i]) <= base + 1 && startsBlock(lines, i)) break
          body.push(lines[i].slice(Math.min(content, indentOf(lines[i]))))
          i += 1
        }
        const task = body[0].match(/^\[([ xX])\]\s+/)
        if (task) body[0] = body[0].slice(task[0].length)
        items.push({ checked: task ? task[1] !== ' ' : null, blocks: parse(body, depth + 1) })
        let next = i
        while (next < lines.length && !lines[next].trim()) next += 1
        if (next < lines.length && MARKER.test(lines[next]) && indentOf(lines[next]) >= base) i = next
      }
      blocks.push({ type: 'list', ordered: /\d/.test(marker[2]), start: parseInt(marker[2], 10) || 1, items })
      continue
    }
    const body = [line.trimStart()]
    i += 1
    while (i < lines.length && lines[i].trim() && !startsBlock(lines, i)) body.push(lines[i++].trimStart())
    blocks.push({ type: 'p', text: body.join('\n').trimEnd() })
  }
  return blocks
}
