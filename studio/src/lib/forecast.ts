import { COMMAND } from '@/lib/workspace'
import { useCallback, useEffect, useState } from 'react'
import type { ExtensionPlatform } from '@/lib/xhsExtensionBridge'

/** 一方的预测。hidden：对方猜了，等自己猜完才给看；late：发布后才猜的，不算 */
export interface Guess {
  views?: number | null
  why?: string
  at?: string
  off?: number // 差几倍，有结果才有
  hidden?: boolean
  late?: boolean
}
export interface ForecastRow {
  item: string
  platform: ExtensionPlatform
  title: string
  me: Guess | null
  ai: Guess | null
  lesson: string
  publishedAt: string | null
  state: 'waiting' | 'live' | 'due' | 'settled'
  actual: { views: number; day: number } | null
  now: { views: number; day: number } | null
}
export interface ForecastSide {
  count: number
  off: number | null
  hits: number
  lean: number | null // 大于 1 是习惯猜高
  recent: number | null
  before: number | null
}
export interface ForecastData {
  rows: ForecastRow[]
  reference: Partial<Record<ExtensionPlatform, { count: number; low: number; median: number; high: number } | null>>
  summary: { me: ForecastSide; ai: ForecastSide }
}

async function read(res: Response) {
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.rows) throw new Error(data.error || '后台没有这个功能，请重启 Studio 再试')
  return data as ForecastData
}
const post = async (body: unknown) =>
  read(await fetch('/api/forecast', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))

export const saveGuesses = (projectId: string, item: string, guesses: { platform: ExtensionPlatform; views: string; why: string }[]) => post({ projectId, item, guesses })
export const saveLesson = (projectId: string, item: string, platform: ExtensionPlatform, lesson: string) => post({ projectId, item, platform, lesson })

/** 一个账号的预测。存完以后用 setData 放回新的 */
export function useForecasts(projectId: string | undefined) {
  const [data, setData] = useState<ForecastData | null>(null)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    if (!projectId) return
    try {
      setData(await read(await fetch(`/api/forecast?${new URLSearchParams({ projectId })}`, { cache: 'no-store' })))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [projectId])
  useEffect(() => {
    setData(null)
    void reload()
    window.addEventListener('studio:refresh', reload)
    window.addEventListener('studio:forecast', reload)
    return () => {
      window.removeEventListener('studio:refresh', reload)
      window.removeEventListener('studio:forecast', reload)
    }
  }, [reload])
  return { data, error, setData }
}

export const CLOSE = 1.5
/** 「猜准了」「高了 2.3 倍」 */
export function offText(guess: number, actual: number, off: number) {
  if (off <= CLOSE) return '猜准了'
  return `猜${guess > actual ? '高' : '低'}了 ${off.toFixed(1)} 倍`
}

export const askAi = (projectId: string, item: string) =>
  `帮我预测 ${item} 发出去 7 天后的播放量。先运行 ${COMMAND} forecast brief ${item} -a ${projectId} 看资料，再用 ${COMMAND} forecast add 给每个平台记下你的预测和理由。先别问我猜了多少。`
