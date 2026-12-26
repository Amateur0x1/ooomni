export type FinanceType = 'expense' | 'income'

export interface FinanceEntry {
  id: string
  date: string // YYYY-MM-DD
  type: FinanceType
  amount: number // 元
  category: string
  title: string
  post?: string
  note?: string
}

/** 表单里的一笔；金额先当文字，存的时候由后台检查 */
export interface FinanceDraft extends Omit<FinanceEntry, 'amount'> {
  amount: string
}

export interface FinanceData {
  entries: FinanceEntry[]
  categories: Record<FinanceType, string[]>
}

async function read(res: Response) {
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.entries) throw new Error(data.error || '后台没有这个功能，请重启 Studio 再试')
  return data as FinanceData
}

export const loadFinance = async (projectId: string) => read(await fetch(`/api/finance?${new URLSearchParams({ projectId })}`, { cache: 'no-store' }))

const post = async (body: unknown) =>
  read(await fetch('/api/finance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))

export const saveFinance = (projectId: string, entry: FinanceDraft, again = false) => post({ projectId, entry, again })
export const removeFinance = (projectId: string, id: string) => post({ projectId, remove: id })

/** 整数不带小数，有零头就写足两位 */
export const formatYuan = (n: number) => n.toLocaleString('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })

/** 按分相加，免得出现 0.30000000000000004 */
export const total = (entries: FinanceEntry[], type: FinanceType) =>
  entries.reduce((sum, e) => sum + (e.type === type ? Math.round(e.amount * 100) : 0), 0) / 100
