// 页面和后台之间的一条长连接（SSE）。断开后浏览器会自己重连；连上时告诉页面现在是哪一版界面。
import fs from 'node:fs'
import path from 'node:path'

export function createLive({ distDir, pendingJob = () => null }) {
  const clients = new Set()
  // index.html 里带着打包文件的名字，内容变了就是换了新界面
  const build = () => {
    try {
      return fs.readFileSync(path.join(distDir, 'index.html'), 'utf8').match(/assets\/index-[\w-]+\.js/)?.[0] || ''
    } catch {
      return ''
    }
  }
  let current = build()
  const send = (res) => res.write(`event: hello\ndata: ${JSON.stringify({ build: current })}\n\n`)

  setInterval(() => {
    const next = build()
    if (next && next !== current) {
      current = next
      clients.forEach(send)
    } else clients.forEach((res) => res.write(': ping\n\n'))
  }, 3000).unref()

  const tell = (res, job) => res.write(`event: sync-job\ndata: ${JSON.stringify(job)}\n\n`)

  function handle(req, res, pathname) {
    if (req.method !== 'GET' || pathname !== '/api/live') return false
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store' })
    res.write('retry: 1000\n\n')
    clients.add(res)
    send(res)
    // 页面是为了同步才打开的，或者中途刷新过：把正在进行的那件告诉它
    const job = pendingJob()
    if (job) tell(res, job)
    res.on('close', () => clients.delete(res))
    return true
  }

  return { handle, announce: (job) => clients.forEach((res) => tell(res, job)) }
}
