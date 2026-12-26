// 还没有内容文件夹时先开这个：同一个网址，只做一件事，就是选文件夹。选好以后原地换成真正的 Studio。
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { bindHome, checkHome } from '../src/bind.mjs'
import { findHome, MARKER, short } from '../src/workspace.mjs'
import { createAccess } from './access.mjs'
import { EXTENSION_DIR } from './extension.mjs'
import { DIST_DIR, serveIndex } from './page.mjs'

const TYPES = { '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' }

const full = (text) => {
  const raw = String(text || '').trim()
  const dir = raw === '~' || /^~[\\/]/.test(raw) ? path.join(os.homedir(), raw.slice(1)) : raw
  if (!path.isAbsolute(dir)) throw new Error('要写完整的位置，比如 ~/ooomni-content')
  return path.resolve(dir)
}

/** 一个文件夹里有哪些子文件夹，以及能不能用它放内容 */
function look(text) {
  const dir = full(text)
  const stat = fs.statSync(dir, { throwIfNoEntry: false })
  if (stat && !stat.isDirectory()) throw new Error('这是一个文件，不是文件夹')
  let entries = []
  if (stat) {
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => !d.name.startsWith('.'))
    } catch {
      throw new Error('没有权限打开这个文件夹')
    }
  }
  let problem = ''
  try {
    checkHome(dir)
  } catch (e) {
    problem = e.message
  }
  return {
    path: short(dir),
    parent: path.dirname(dir) === dir ? '' : short(path.dirname(dir)),
    exists: Boolean(stat),
    empty: entries.length === 0,
    ready: fs.existsSync(path.join(dir, MARKER)), // 以前就是 Ooomni 的内容文件夹
    problem,
    folders: entries.filter((d) => d.isDirectory()).map((d) => d.name).sort((a, b) => a.localeCompare(b, 'zh-CN')).slice(0, 300),
  }
}

export function startSetup(port) {
  const access = createAccess({ port, extensionDir: EXTENSION_DIR })
  const lost = findHome()?.dir // 绑过，但文件夹不见了
  let done = false

  const server = http.createServer((req, res) => {
    const send = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    let url
    let pathname
    try {
      url = new URL(req.url || '/', 'http://127.0.0.1')
      pathname = decodeURIComponent(url.pathname)
    } catch {
      return send(400, { error: '网址不对' })
    }
    if (!access.check(req, res, pathname)) return
    if (req.method === 'OPTIONS') return res.writeHead(204).end()

    if (pathname === '/api/health') {
      // AI 也可能在这时运行了 init，那就不用再选
      const found = findHome()
      send(200, { app: 'ooomni', setup: true })
      if (found && fs.existsSync(found.dir)) open(found.dir)
      return
    }
    if (req.method === 'GET' && pathname === '/api/setup') {
      try {
        return send(200, look(url.searchParams.get('path')))
      } catch (e) {
        return send(400, { error: e.message })
      }
    }
    if (req.method === 'POST' && pathname === '/api/setup') {
      let body = ''
      req.on('data', (c) => {
        body += c
        if (body.length > 10_000) req.destroy()
      })
      req.on('end', () => {
        try {
          const dir = full(JSON.parse(body).path)
          bindHome(dir)
          console.log(`内容文件夹：${short(dir)}`)
          send(200, { ok: true })
          open(dir)
        } catch (e) {
          send(400, { error: e.code === 'EACCES' || e.code === 'EPERM' ? '没有权限在这里新建文件，换一个位置' : e.message })
        }
      })
      return
    }
    if (pathname.startsWith('/api/')) return send(409, { error: '先选一个放内容的文件夹' })

    const file = path.resolve(DIST_DIR, pathname.slice(1))
    if (pathname !== '/index.html' && file.startsWith(DIST_DIR + path.sep) && fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' })
      return fs.createReadStream(file).pipe(res)
    }
    serveIndex(res, { setup: true, lost: lost ? short(lost) : undefined })
  })

  /** 关掉自己，在同一个端口打开 Studio */
  function open(dir) {
    if (done) return
    done = true
    process.env.OOOMNI_HOME = dir
    server.close(() => import('./server.mjs'))
    setTimeout(() => server.closeAllConnections(), 200)
  }

  server.on('error', (err) => {
    if (err.code !== 'EADDRINUSE') throw err
    console.error(`端口 ${port} 已经被占用，多半是 Studio 已经开着了：http://127.0.0.1:${port}`)
    process.exit(78)
  })
  server.listen(port, '127.0.0.1', () => console.log(`还没有内容文件夹，到这里选一个：http://127.0.0.1:${port}`))
}
