import { useEffect } from 'react'
import { getAnalyticsStatus, pingXhsExtension, startAnalyticsSync, subscribeXhsExtensionEvents, type AnalyticsSyncTaskState, type ExtensionPlatform } from '@/lib/xhsExtensionBridge'

interface SyncJob {
  id: string
  projectId: string
  platforms: ExtensionPlatform[]
  status: 'waiting' | 'claimed' | 'running' | 'done' | 'error' | 'cancelled'
  taskId?: string
}

const report = (body: Record<string, unknown>): Promise<{ ok: boolean }> =>
  fetch('/api/sync-job/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 命令行请求同步时，由打开着的页面领走，交给插件去做，再把进度报回后台。 */
export function useSyncJobs() {
  useEffect(() => {
    const tried = new Set<string>()
    let following: SyncJob | null = null

    const forward = (task: (AnalyticsSyncTaskState & { errors?: unknown }) | null | undefined) => {
      if (!task || !following || task.id !== following.taskId) return
      const { id } = following
      if (task.status !== 'running') following = null
      void report({ id, status: task.status, message: task.message, errors: task.errors }).catch(() => {})
    }

    const take = async (job: SyncJob) => {
      // 页面刚打开时插件可能还没醒
      let installed = false
      for (let i = 0; i < 4 && !installed; i++) {
        if (i) await sleep(300)
        installed = (await pingXhsExtension()).installed
      }
      if (!installed) return void (await report({ id: job.id, status: 'no-extension' }))
      if (!(await report({ id: job.id, status: 'claimed' })).ok) return
      const r = await startAnalyticsSync({ projectId: job.projectId, platforms: job.platforms, limit: 40 }).catch(() => ({ ok: false, error: '插件没有回应', taskId: undefined }))
      await report(r.ok ? { id: job.id, status: 'running', taskId: r.taskId } : { id: job.id, status: 'error', message: r.error || '没能开始同步' })
    }

    const onJob = (e: Event) => {
      const job = (e as CustomEvent<SyncJob>).detail
      if (job.status === 'waiting' && !tried.has(job.id)) {
        tried.add(job.id)
        void take(job).catch(() => {})
      }
      // 哪个页面都可以接着报进度，领走的那个关掉也不会断
      if (job.status === 'running' && job.taskId) {
        following = job
        void getAnalyticsStatus().then((r) => forward(r.task), () => {})
      }
    }
    window.addEventListener('studio:sync-job', onJob)
    const stop = subscribeXhsExtensionEvents({ onAnalyticsStatus: forward })
    return () => {
      window.removeEventListener('studio:sync-job', onJob)
      stop()
    }
  }, [])
}
