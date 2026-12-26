import { useCallback, useEffect, useState } from 'react'
import { changeAnalytics, loadAnalytics, type AccountAnalytics } from '@/lib/analytics'
import { PLATFORMS } from '@/lib/platformAssets'
import { getAnalyticsStatus, startAnalyticsSync, subscribeXhsExtensionEvents, type AnalyticsSyncTaskState, type ExtensionPlatform } from '@/lib/xhsExtensionBridge'

export const boundPlatforms = (data: AccountAnalytics) => PLATFORMS.filter((p) => data.bindings[p])

/** 一个账号的平台数据、绑定和同步进度；数据页和连接器页共用 */
export function useAnalytics(projectId: string) {
  const [data, setData] = useState<AccountAnalytics | null>(null)
  const [error, setError] = useState('')
  const [task, setTask] = useState<AnalyticsSyncTaskState | null>(null)
  const [syncError, setSyncError] = useState('')

  const reload = useCallback(() => {
    loadAnalytics(projectId).then((d) => {
      setData(d)
      setError('')
    }, (e) => setError(String(e?.message || e)))
  }, [projectId])

  useEffect(() => {
    reload()
    window.addEventListener('studio:refresh', reload)
    return () => window.removeEventListener('studio:refresh', reload)
  }, [reload])
  useEffect(() => {
    const mine = (t: AnalyticsSyncTaskState | null) => (t && t.projectId === projectId ? t : null)
    getAnalyticsStatus().then((r) => r.task?.status === 'running' && setTask(mine(r.task)), () => {})
    return subscribeXhsExtensionEvents({
      onAnalyticsStatus: (t) => {
        setTask(mine(t))
        if (t && t.projectId === projectId && t.status !== 'running') reload()
      },
    })
  }, [projectId, reload])
  // 侧边栏上的「已连接几个」跟着变
  useEffect(() => {
    if (data) window.dispatchEvent(new CustomEvent('studio:bound', { detail: { projectId, count: boundPlatforms(data).length } }))
  }, [data, projectId])

  const start = async (run: () => Promise<{ ok: boolean; error?: string }>) => {
    setSyncError('')
    setTask(null)
    try {
      const r = await run()
      if (!r.ok) setSyncError(r.error || '没能开始同步')
    } catch {
      setSyncError('没有检测到 Ooomni 插件。在 chrome://extensions 里装好或刷新它，再刷新这个页面')
    }
  }
  const sync = (platforms: ExtensionPlatform[]) => start(() => startAnalyticsSync({ projectId, platforms, limit: 40 }))
  const change = (action: Parameters<typeof changeAnalytics>[0], body: Record<string, unknown>) =>
    changeAnalytics(action, { projectId, ...body }).then(setData, (e) => setError(String(e?.message || e)))

  return { data, error, task, syncError, running: task?.status === 'running', start, sync, change }
}

export type Analytics = ReturnType<typeof useAnalytics>
