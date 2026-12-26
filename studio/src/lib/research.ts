export interface ResearchReport {
  file: string // research/ 里的相对路径
  title: string
  date: string
  intro: string
  raw: boolean
}

export async function loadReport(projectId: string, file: string): Promise<string> {
  const res = await fetch(`/api/research?${new URLSearchParams({ projectId, file })}`, { cache: 'no-store' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data.body
}

async function post(body: unknown) {
  const res = await fetch('/api/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.file) throw new Error(data.error || '后台没有这个功能，请重启 Studio 再试')
  return data.file as string
}
export const createReport = (projectId: string, title: string) => post({ projectId, title })
/** base 是打开时的原文；文件被别处改过就存不进去 */
export const saveReport = (projectId: string, file: string, body: string, base: string) => post({ projectId, file, body, base })
export const removeReport = (projectId: string, file: string) => post({ projectId, file, remove: true })

/** 文件开头的「# 标题」单独编辑，其余是正文 */
export function splitReport(text: string, fallback: string) {
  const m = text.match(/^\s*#[ \t]+(.+?)[ \t]*\r?(?:\n|$)/)
  return m ? { title: m[1], body: text.slice(m[0].length).replace(/^\s*\n/, '') } : { title: fallback, body: text }
}
export const joinReport = ({ title, body }: { title: string; body: string }) => `# ${title.trim()}\n\n${body.trimEnd()}\n`

export async function saveReferenceAccounts(entryName: string, accounts: string[]): Promise<void> {
  const res = await fetch('/api/references/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entryName, accounts }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
}
