// 命令行请 Studio 同步数据。命令行够不到浏览器插件，所以由打开着的 Studio 页面领走，再交给插件：
//   ooomni data sync -> 后台记下一件事 -> 页面领走 -> 插件去各平台读 -> 页面把进度报回来 -> 命令行来问结果
// 同一时间只做一件；只记在内存里，重启就没了。
import crypto from 'node:crypto'

const WAIT_MS = 10_000 // 还没人领，命令行也不来问了（放弃了，或按了 Ctrl+C）：作废，免得以后打开页面突然开始同步
const QUIET_MS = 5 * 60_000 // 领走后一直没有消息，当作断了
const ACTIVE = ['waiting', 'claimed', 'running']
const ENDED = ['done', 'error', 'cancelled']

export function createSyncJobs({ home, platformKeys, hasAccount, announce, now = Date.now }) {
  let job = null

  function current() {
    if (job && ACTIVE.includes(job.status)) {
      const quiet = now() - job.updatedAt
      if (job.status === 'waiting' ? now() - job.askedAt > WAIT_MS : quiet > QUIET_MS) {
        job = { ...job, status: 'error', message: job.status === 'waiting' ? '没有 Studio 页面来接' : '插件很久没有回应，不知道有没有同步完' }
      }
    }
    return job
  }
  const active = () => ACTIVE.includes(current()?.status)

  function request({ projectId, platforms, home: wanted }) {
    if (wanted !== home) throw new Error(`Studio 打开的是另一个内容文件夹：${home}`)
    if (!hasAccount(projectId)) throw new Error('账号不存在')
    const list = [...new Set(Array.isArray(platforms) ? platforms : [])]
    if (!list.length || list.some((p) => !platformKeys.includes(p))) throw new Error('不支持的平台')
    if (active()) throw new Error('已经有一次同步在进行，等它完成再来')
    job = { id: crypto.randomUUID(), projectId, platforms: list, status: 'waiting', message: '', noExtension: false, createdAt: new Date(now()).toISOString(), updatedAt: now(), askedAt: now() }
    announce(job)
    return job
  }

  /** 页面报来的消息。claim 只有第一个页面能成功，免得开了两个页面就同步两次。 */
  function report({ id, status, taskId, message, errors }) {
    if (!active() || job.id !== id) return { ok: false }
    if (status === 'no-extension') {
      if (job.status === 'waiting') job.noExtension = true
      return { ok: true }
    }
    if (status === 'claimed') {
      if (job.status !== 'waiting') return { ok: false }
    } else if (job.status === 'waiting' || !['running', ...ENDED].includes(status)) return { ok: false }
    const started = taskId && !job.taskId
    job = {
      ...job,
      status,
      ...(started && { taskId: String(taskId).slice(0, 80) }),
      message: String(message ?? job.message).slice(0, 4000),
      ...(errors && typeof errors === 'object' && {
        errors: Object.fromEntries(Object.entries(errors).filter(([p]) => platformKeys.includes(p)).map(([p, e]) => [p, { code: String(e?.code || '').slice(0, 60), error: String(e?.error || '').slice(0, 500) }])),
      }),
      updatedAt: now(),
    }
    if (started) announce(job)
    return { ok: true }
  }

  /** 返回 true 表示已经处理了这个请求 */
  function handle(req, res, pathname) {
    if (pathname !== '/api/sync-job' && pathname !== '/api/sync-job/report') return false
    const send = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    if (req.method === 'GET' && pathname === '/api/sync-job') {
      const found = current()
      if (found) found.askedAt = now()
      send(200, { job: found })
      return true
    }
    if (req.method !== 'POST') {
      send(405, { error: '不支持' })
      return true
    }
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size <= 100_000) chunks.push(c)
    })
    req.on('end', () => {
      try {
        if (size > 100_000) throw new Error('数据太大')
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
        send(200, pathname.endsWith('/report') ? report(body) : { job: request(body) })
      } catch (err) {
        send(400, { error: String(err?.message || err) })
      }
    })
    return true
  }

  return { request, report, current, active, handle }
}
