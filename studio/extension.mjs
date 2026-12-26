// 插件：在哪个文件夹、是哪一版、在访达里打开它
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const EXTENSION_DIR = path.resolve(fileURLToPath(new URL('../extension', import.meta.url)))

export function extensionVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'manifest.json'), 'utf8')).version
  } catch {
    return ''
  }
}

const REVEAL = {
  darwin: ['open', ['-R', EXTENSION_DIR]],
  win32: ['explorer.exe', [`/select,${EXTENSION_DIR}`]],
}

/** 只会打开这一个固定的文件夹，不收路径 */
export function handleExtension(req, res, pathname) {
  if (req.method !== 'POST' || pathname !== '/api/extension/reveal') return false
  const [bin, args] = REVEAL[process.platform] || ['xdg-open', [path.dirname(EXTENSION_DIR)]]
  const child = spawn(bin, args, { stdio: 'ignore', detached: true })
  const answer = (code, data) => {
    if (res.headersSent) return
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(data))
  }
  child.on('error', () => answer(500, { error: '没能打开文件夹，复制上面的路径自己打开吧' }))
  child.on('spawn', () => answer(200, { ok: true }))
  child.unref()
  return true
}
