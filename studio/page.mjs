// 打包好的网页：Studio 和第一次打开时的引导用的是同一份
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CMD } from '../src/workspace.mjs'
import { EXTENSION_DIR, extensionVersion } from './extension.mjs'

export const DIST_DIR = fileURLToPath(new URL('./dist', import.meta.url))

/** 页面要知道内容放在哪、命令叫什么：写进 index.html，一打开就有 */
export function serveIndex(res, extra) {
  let html
  try {
    html = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8')
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Studio 的网页还没有打包，先在程序文件夹里运行 npm install 和 npm run build')
    return
  }
  const info = JSON.stringify({ command: CMD, extension: EXTENSION_DIR, extensionVersion: extensionVersion(), ...extra }).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
  res.end(html.replace('<head>', () => `<head><meta name="ooomni" content="${info}">`))
}
