// 谁可以访问 Studio。端口只对本机开放，但浏览器也在本机，别的网页能借它发请求，所以还要看是谁发的：
//   Studio 自己的页面、你自己的 Ooomni 插件   -> 全部
//   平台页面                             -> 只能读正在发布的那几个文件，由插件临时开许可
//   没有 Origin 的（本机命令行、直接打开）  -> 可以；浏览器从别的网页发写入请求时一定会带 Origin
//   其他网页、其他插件                    -> 拒绝
import crypto from 'node:crypto'
import fs from 'node:fs'

const GRANT_MS = 2 * 3600 * 1000
const PLATFORM_ORIGINS = new Set([
  'https://creator.xiaohongshu.com',
  'https://creator.douyin.com',
  'https://member.bilibili.com',
  'https://mp.weixin.qq.com',
  'https://www.instagram.com',
  'https://studio.youtube.com',
  'https://x.com',
  'https://twitter.com',
])

/** 「加载已解压的扩展程序」的 ID 由文件夹路径算出来，别的插件冒充不了。 */
export function extensionIdFor(dir) {
  const hex = crypto.createHash('sha256').update(dir).digest('hex').slice(0, 32)
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('')
}

export function createAccess({ port, extensionDir, extensionId = process.env.OOOMNI_EXTENSION_ID }) {
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`])
  const studio = new Set([...hosts].map((h) => `http://${h}`))
  let dir = extensionDir
  try {
    dir = fs.realpathSync(extensionDir)
  } catch {
    // 没装插件也能用 Studio
  }
  // 自带的插件，加上 OOOMNI_EXTENSION_ID 里写的（几个用逗号隔开）
  const extensions = new Set([extensionIdFor(dir), ...String(extensionId || '').split(',').map((s) => s.trim()).filter(Boolean)].map((id) => `chrome-extension://${id}`))
  let grant = null // { origin, paths, until }

  const granted = (origin, pathname) =>
    Boolean(grant) && grant.origin === origin && Date.now() < grant.until && grant.paths.has(pathname)

  function reject(res, message) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: message }))
    return false
  }

  /** 放行返回 true；不放行就已经回了 403。 */
  function check(req, res, pathname) {
    // 图片、脚本标签和 iframe 也不能从别的网站嵌进去
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Vary', 'Origin')

    // 防止别的域名把自己解析到 127.0.0.1，冒充同一个网站
    if (!hosts.has(String(req.headers.host || '').toLowerCase())) return reject(res, '只能从 127.0.0.1 或 localhost 打开')

    const origin = req.headers.origin
    if (origin === undefined || studio.has(origin)) return true

    if (extensions.has(origin)) {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS')
    } else if (PLATFORM_ORIGINS.has(origin) && ['GET', 'HEAD', 'OPTIONS'].includes(req.method) && granted(origin, pathname)) {
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
    } else if (origin.startsWith('chrome-extension://')) {
      return reject(res, `Studio 不认识这个插件（${origin.slice(19)}）。如果是你自己的 Ooomni 插件，用 OOOMNI_EXTENSION_ID=<插件 ID> 启动 Studio`)
    } else return reject(res, '这个网页不能访问 Ooomni')

    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type')
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type')
    res.setHeader('Access-Control-Allow-Private-Network', 'true')
    return true
  }

  /** 插件开始发布时调用：只许这个平台读这几个文件，新的许可会顶掉旧的。 */
  function allowPublish(requestOrigin, { origin, urls }) {
    if (!extensions.has(requestOrigin)) throw new Error('只有 Ooomni 插件能开许可')
    if (!PLATFORM_ORIGINS.has(origin)) throw new Error('不是支持的发布平台')
    const paths = (Array.isArray(urls) ? urls : []).slice(0, 100).map((u) => {
      const url = new URL(u)
      const pathname = decodeURIComponent(url.pathname)
      if (!studio.has(url.origin) || pathname.startsWith('/api/')) throw new Error(`不能开放：${u}`)
      return pathname
    })
    grant = { origin, paths: new Set(paths), until: Date.now() + GRANT_MS }
    return { ok: true, files: paths.length }
  }

  return { check, allowPublish }
}
