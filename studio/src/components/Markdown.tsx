import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { INLINE, parseMarkdown, type Block, type ListItem } from '@/lib/markdown'
import { cn } from '@/lib/utils'

// 文档里的 HTML 一律当普通文字显示；链接只认 http(s)、mailto；图片只显示本机的，外面的给链接。
function Link({ href, children }: { href: string; children: ReactNode }) {
  if (!/^(https?:\/\/|mailto:)/i.test(href)) return <span title={href}>{children}</span>
  return (
    <a href={href} target="_blank" rel="noreferrer" className="break-words text-primary underline-offset-2 hover:underline">
      {children}
    </a>
  )
}

function inline(text: string, breaks: boolean): ReactNode {
  const out: ReactNode[] = []
  let at = 0
  const plain = (s: string) => {
    if (!s) return
    s.split('\n').forEach((line, i) => {
      if (i) out.push(breaks || / {2}$/.test(s.split('\n')[i - 1]) ? <br key={out.length} /> : ' ')
      out.push(line)
    })
  }
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(at, m.index))
    at = m.index + m[0].length
    const key = out.length
    if (m[1]) out.push(m[1])
    else if (m[2])
      out.push(
        <code key={key} className="break-words rounded bg-muted px-1 py-0.5 font-mono text-[0.88em]">
          {m[3].trim() || m[3]}
        </code>,
      )
    else if (m[6]) {
      const local = m[6].startsWith('/') && !m[6].startsWith('//')
      if (m[4] && local) out.push(<img key={key} src={m[6]} alt={m[5]} loading="lazy" className="my-2 max-h-[480px] max-w-full rounded-lg" />)
      else out.push(<Link key={key} href={m[6]}>{m[4] ? m[5] || '图片' : inline(m[5], breaks)}</Link>)
    } else if (m[7]) out.push(<Link key={key} href={m[7]}>{m[7]}</Link>)
    else if (m[8] || m[9]) out.push(<strong key={key} className="font-semibold text-foreground">{inline(m[8] || m[9], breaks)}</strong>)
    else if (m[10]) out.push(<del key={key}>{inline(m[10], breaks)}</del>)
    else out.push(<em key={key}>{inline(m[11] || m[12], breaks)}</em>)
  }
  plain(text.slice(at))
  return out.map((n, i) => <Fragment key={i}>{n}</Fragment>)
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="group relative">
      <pre aria-label={lang ? `${lang} 代码` : '代码'} className="overflow-x-auto rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
      <button
        type="button"
        aria-label="复制代码"
        title="复制代码"
        onClick={async () => {
          await navigator.clipboard.writeText(code)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
        className="absolute right-2 top-2 cursor-pointer rounded-md border border-border bg-card p-1.5 text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
      >
        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      </button>
    </div>
  )
}

const HEADINGS = ['text-xl font-bold', 'text-lg font-bold', 'text-base font-semibold', 'text-sm font-semibold', 'text-sm font-semibold', 'text-sm font-semibold']

function Item({ item, breaks }: { item: ListItem; breaks: boolean }) {
  // 紧凑列表的第一段不另起段落
  const [first, ...rest] = item.blocks
  const lead = first?.type === 'p' ? inline(first.text, breaks) : null
  return (
    <li className={cn('pl-1', item.checked !== null && 'list-none')}>
      {item.checked !== null && (
        <input type="checkbox" checked={item.checked} readOnly disabled aria-label={item.checked ? '已完成' : '未完成'} className="-ml-5 mr-2 align-[-2px] accent-primary" />
      )}
      {lead}
      <Blocks blocks={lead ? rest : item.blocks} breaks={breaks} className={cn('space-y-1.5', lead && rest.length > 0 && 'mt-1.5')} />
    </li>
  )
}

function Blocks({ blocks, breaks, className }: { blocks: Block[]; breaks: boolean; className?: string }) {
  if (blocks.length === 0) return null
  return (
    <div className={className}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'heading': {
            // 页面自己已有标题，文档里的 # 从 h2 算起
            const Tag = `h${Math.min(6, b.level + 1)}` as 'h2'
            return <Tag key={i} className={cn(HEADINGS[b.level - 1], 'leading-snug text-foreground', i > 0 && 'pt-3')}>{inline(b.text, breaks)}</Tag>
          }
          case 'code':
            return <CodeBlock key={i} code={b.text} lang={b.lang} />
          case 'hr':
            return <hr key={i} className="my-5 border-border" />
          case 'quote':
            return (
              <blockquote key={i} className="border-l-2 border-primary/50 pl-4 text-muted-foreground">
                <Blocks blocks={b.blocks} breaks={breaks} className="space-y-2" />
              </blockquote>
            )
          case 'list': {
            const items = b.items.map((it, k) => <Item key={k} item={it} breaks={breaks} />)
            return b.ordered ? (
              <ol key={i} start={b.start} className="list-decimal space-y-1.5 pl-6 marker:text-muted-foreground">{items}</ol>
            ) : (
              <ul key={i} className="list-disc space-y-1.5 pl-6 marker:text-muted-foreground">{items}</ul>
            )
          }
          case 'table':
            return (
              <div key={i} className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-left">
                  <thead className="bg-muted/50">
                    <tr>
                      {b.head.map((c, k) => (
                        <th key={k} scope="col" style={{ textAlign: b.align[k] }} className="whitespace-nowrap px-3 py-2 font-semibold">{inline(c, breaks)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={r} className="border-t border-border align-top">
                        {b.head.map((_, k) => (
                          <td key={k} style={{ textAlign: b.align[k] }} className="px-3 py-2">{inline(row[k] || '', breaks)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          default:
            return <p key={i}>{inline(b.text, breaks)}</p>
        }
      })}
    </div>
  )
}

/** breaks：单个换行也换行。中文文案按行写，要开；按固定宽度折行的英文文档不用。 */
export function Markdown({ source, breaks = false, className }: { source: string; breaks?: boolean; className?: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  return <Blocks blocks={blocks} breaks={breaks} className={cn('space-y-3 break-words text-sm leading-relaxed text-foreground/90', className)} />
}
