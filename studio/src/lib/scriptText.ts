// 对稿的纯文本写法：换行就是下一句，「## 开头」是段落名。停顿、留言和说明不显示，但跟着原来的句子走
export interface TextRow { id: number; type: 'section' | 'line' | 'remark'; text: string; pause?: number | null; note?: string }

const shown = (rows: TextRow[]) => rows.filter((r) => r.type === 'section' || (r.type === 'line' && r.text.trim()))

export const toText = (rows: TextRow[]) =>
  shown(rows).map((r, i) => (r.type === 'section' ? `${i ? '\n' : ''}## ${r.text}` : r.text.trim())).join('\n')

type Part = Pick<TextRow, 'type' | 'text'> & { pause?: number }
const parse = (text: string): Part[] =>
  text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const head = l.match(/^#+\s*(.*)$/)
    if (head) return { type: 'section', text: head[1] }
    const timed = l.match(/^(.*\S)\s*[|｜]\s*(\d+(?:\.\d+)?)$/) // 从别处贴来的「一句话。|0.6」
    return timed ? { type: 'line', text: timed[1], pause: Math.min(10, Number(timed[2])) } : { type: 'line', text: l }
  })

const same = (a: Part, b: TextRow) => a.type === b.type && a.text === b.text.trim()

/** 这段文字和这些句子是不是一回事 */
export function matches(text: string, rows: TextRow[]) {
  const parts = parse(text)
  const old = shown(rows)
  return parts.length === old.length && parts.every((p, i) => same(p, old[i]))
}

/**
 * 把改过的文字变回句子。没动的句子原样留着；改了字的留着停顿和留言；拆开的跟着后半句。
 * known 是打开纯文本时的句子：剪走再贴到别处，也找得回停顿。
 */
export function fromText(text: string, rows: TextRow[], known: TextRow[], newId: () => number): TextRow[] {
  const parts = parse(text)
  const old = shown(rows)
  let head = 0
  while (head < parts.length && head < old.length && same(parts[head], old[head])) head++
  let tail = 0
  while (tail < parts.length - head && tail < old.length - head && same(parts[parts.length - 1 - tail], old[old.length - 1 - tail])) tail++
  const cut = old.slice(head, old.length - tail)
  const fresh = parts.slice(head, parts.length - tail)
  const used = new Set([...old.slice(0, head), ...old.slice(old.length - tail)].map((r) => r.id))
  const take = (r: TextRow | undefined, p: Part): TextRow | null => {
    if (!r || r.type !== p.type || used.has(r.id)) return null
    used.add(r.id)
    return { ...r, text: p.text, ...(p.pause === undefined ? {} : { pause: p.pause }) }
  }
  // 先认一字不差的，再认同一个位置上改了字的
  const found = fresh.map((p) => take([...cut, ...known].find((r) => !used.has(r.id) && same(p, r)), p))
  const made = fresh.map((p, i) => {
    const twin = cut.length === fresh.length ? cut[i] : i === fresh.length - 1 ? cut.at(-1) : undefined
    return found[i] || take(twin, p) || { id: newId(), type: p.type, text: p.text, ...(p.type === 'line' ? { pause: p.pause ?? null, note: '' } : {}) }
  })
  // 两句并成一句，前一句的留言也带上
  const lost = cut.filter((r) => r.note?.trim() && !used.has(r.id)).map((r) => r.note!.trim())
  const last = made.at(-1)
  if (lost.length && cut.length > fresh.length && last?.type === 'line' && cut.some((r) => r.text.trim() && last.text.includes(r.text.trim()) && !used.has(r.id))) last.note = [...lost, last.note].filter(Boolean).join('；')

  const next = [...old.slice(0, head), ...made, ...old.slice(old.length - tail)]
  // 说明放回它原来跟着的那一句后面
  let after = 0
  const top: TextRow[] = []
  const notes = new Map<number, TextRow[]>()
  for (const r of rows) {
    if (r.type !== 'remark') after = r.id
    else if (rows[0] !== r && next.some((x) => x.id === after)) notes.set(after, [...(notes.get(after) || []), r])
    else top.push(r)
  }
  return [...top, ...next.flatMap((r) => [r, ...(notes.get(r.id) || [])])]
}
