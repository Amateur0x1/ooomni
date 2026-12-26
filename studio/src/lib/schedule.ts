import type { ExtensionPlatform } from '@/lib/xhsExtensionBridge'

export type ScheduleStatus = 'idea' | 'making' | 'ready' | 'published'

export interface ScheduleItem {
  id: string
  date: string // YYYY-MM-DD, '' = still in the idea pool
  time: string // HH:mm
  title: string
  kind: string
  status: ScheduleStatus
  note: string
  platforms?: ExtensionPlatform[] // 打算发哪些平台；没写就看作品里准备了哪些
}

export const STATUS_LABEL: Record<ScheduleStatus, string> = {
  idea: '选题',
  making: '制作中',
  ready: '待发布',
  published: '已发布',
}

const pad = (n: number) => String(n).padStart(2, '0')

export const toDateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Monday-first weeks that cover the month ("YYYY-MM"). */
export function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number)
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7
  const total = Math.ceil((lead + new Date(y, m, 0).getDate()) / 7) * 7
  return Array.from({ length: total }, (_, i) => toDateKey(new Date(y, m - 1, 1 - lead + i)))
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  return toDateKey(new Date(y, m - 1 + by, 1)).slice(0, 7)
}

async function post(body: unknown): Promise<ScheduleItem[]> {
  const res = await fetch('/api/schedule', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) throw new Error(data.error || '保存排期失败')
  return data.schedule
}

/** 带上 id 就只改 item 里写了的那几项 */
export const saveScheduleItem = (projectId: string, item: Partial<ScheduleItem>, id?: string) => post({ projectId, item, patch: id })
export const removeScheduleItem = (projectId: string, id: string) => post({ projectId, remove: id })

/** 建一条作品，返回它的编号；from 是从哪条选题开始 */
export async function createPost(projectId: string, body: { title: string; note: string; from?: string }): Promise<string> {
  const res = await fetch('/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, ...body }) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.postId) throw new Error(data.error || '后台没有这个功能，请重启 Studio 再试')
  return data.postId
}

/** 还没定日期的选题 */
export const newIdea = (title = '', note = ''): ScheduleItem => ({ id: '', date: '', time: '18:00', title, kind: '', status: 'idea', note })
