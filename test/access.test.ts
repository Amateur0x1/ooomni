// 真的 Studio，逐个来源发请求，看谁进得来。
import { test, beforeAll, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { extensionIdFor } from '../studio/access.mjs'

const STUDIO_DIR = fileURLToPath(new URL('../studio/', import.meta.url))
const EXT_DIR = fs.realpathSync(fileURLToPath(new URL('../extension', import.meta.url)))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-access-'))
const PORT = 41000 + (process.pid % 20000)
const SELF = `http://127.0.0.1:${PORT}`
const EXT = `chrome-extension://${extensionIdFor(EXT_DIR)}`
const XHS = 'https://creator.xiaohongshu.com'
const VIDEO = '/media/demo/posts/M01/xhs/视频 1.mp4'
let studio

// http.request 才能改 Host 和 Origin
const ask = (pathname: string, { method = 'GET', body, ...headers }: Record<string, any> = {}): Promise<{ status: number | undefined; headers: http.IncomingHttpHeaders; text: string }> =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      let text = ''
      res.on('data', (c) => (text += c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }))
    })
    req.on('error', reject)
    req.end(body)
  })

beforeAll(async () => {
  const dir = path.join(tmp, 'media/demo/posts/M01/xhs')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, '视频 1.mp4'), 'VIDEO')
  fs.writeFileSync(path.join(dir, '其他.mp4'), 'OTHER')
  const env: NodeJS.ProcessEnv = { ...process.env, OOOMNI_HOME: tmp, PORT: String(PORT) }
  delete env.OOOMNI_EXTENSION_ID
  studio = spawn('node', ['server.mjs'], { cwd: STUDIO_DIR, env, stdio: 'ignore' })
  for (let i = 0; i < 100; i++) {
    if (await ask('/api/health').then((r) => r.status === 200, () => false)) return
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('Studio 没有启动')
})
afterAll(() => {
  studio?.kill()
  fs.rmSync(tmp, { recursive: true, force: true })
})

const API = ['/api/projects', '/api/sync-job', '/api/references', '/api/analytics?projectId=demo', '/api/finance?projectId=demo', '/api/forecast?projectId=demo', '/api/files?projectId=demo&postId=M01']
const WRITES = ['/api/analytics/sync', '/api/sync-job', '/api/sync-job/report', '/api/publish-config', '/api/schedule', '/api/assets', '/api/skills', '/api/finance', '/api/forecast', '/api/posts', '/api/research', '/api/collect/start', '/api/publish-grant']

test('别的网页、别的插件、本机其他端口：读写都是 403', async () => {
  for (const origin of ['https://evil.example', 'null', 'http://localhost:5173', 'chrome-extension://aaaabbbbccccddddeeeeffffgggghhhh', XHS, `${SELF}.evil.example`]) {
    for (const p of [...API, encodeURI(VIDEO)]) {
      const r = await ask(p, { origin })
      assert.equal(r.status, 403, `${origin} ${p}`)
      assert.equal(r.headers['access-control-allow-origin'], undefined)
    }
    for (const p of WRITES) assert.equal((await ask(p, { method: 'POST', origin, 'content-type': 'text/plain', body: '{"projectId":"demo"}' })).status, 403, `${origin} ${p}`)
    assert.equal((await ask('/api/references/x', { method: 'DELETE', origin })).status, 403)
    assert.equal((await ask('/api/projects', { method: 'OPTIONS', origin })).status, 403)
  }
  assert.equal(fs.existsSync(path.join(tmp, 'media/demo/analytics')), false)
})

test('冒充域名（Host 不对）进不来，坏网址不会让 Studio 停掉', async () => {
  assert.equal((await ask('/api/projects', { host: `evil.example:${PORT}` })).status, 403)
  assert.equal((await ask('/%E0%A4%A')).status, 400)
  assert.equal((await ask('/api/projects')).status, 200)
})

test('Studio 页面和自己的插件照常用', async () => {
  for (const origin of [undefined, SELF, `http://localhost:${PORT}`, EXT]) {
    const h = origin ? { origin } : {}
    for (const p of API) assert.equal((await ask(p, h)).status, 200, `${origin} ${p}`)
    assert.equal((await ask(encodeURI(VIDEO), h)).text, 'VIDEO')
  }
  assert.equal((await ask('/api/collect/start', { method: 'POST', origin: EXT })).status, 200)
  const page = await ask('/')
  assert.match(String(page.headers['content-security-policy'] || ''), /frame-ancestors 'self'/)
  assert.equal(page.headers['cross-origin-resource-policy'], 'same-origin')
})

test('发布许可：只有那个平台、那几个文件、只读', async () => {
  const grant = (origin, body) => ask('/api/publish-grant', { method: 'POST', origin, body: JSON.stringify(body) })
  const good = { origin: XHS, urls: [SELF + encodeURI(VIDEO)] }
  assert.equal((await grant(SELF, good)).status, 400, '只有插件能开')
  assert.equal((await grant(EXT, { ...good, origin: 'https://evil.example' })).status, 400)
  assert.equal((await grant(EXT, { ...good, urls: [`${SELF}/api/projects`] })).status, 400)
  assert.equal((await ask(encodeURI(VIDEO), { origin: XHS })).status, 403)

  assert.equal((await grant(EXT, good)).status, 200)
  const r = await ask(encodeURI(VIDEO), { origin: XHS })
  assert.deepEqual([r.status, r.text, r.headers['access-control-allow-origin']], [200, 'VIDEO', XHS])
  assert.equal((await ask(encodeURI(VIDEO), { origin: XHS, method: 'OPTIONS' })).status, 204)
  assert.equal((await ask(encodeURI(VIDEO), { origin: 'https://x.com' })).status, 403)
  assert.equal((await ask(encodeURI(VIDEO.replace('视频 1', '其他')), { origin: XHS })).status, 403)
  assert.equal((await ask('/api/projects', { origin: XHS })).status, 403)
  assert.equal((await ask(encodeURI(VIDEO), { origin: XHS, method: 'POST' })).status, 403)

  await grant(EXT, { origin: 'https://x.com', urls: [] })
  assert.equal((await ask(encodeURI(VIDEO), { origin: XHS })).status, 403, '新的发布会顶掉旧许可')
})

test('公众号 token 不写进数据文件', async () => {
  const body = JSON.stringify({ projectId: 'demo', platforms: { wechat: { sourceUrl: 'https://mp.weixin.qq.com/cgi-bin/appmsgpublish?token=FAKE123', items: [] } } })
  assert.equal((await ask('/api/analytics/sync', { method: 'POST', origin: EXT, body })).status, 200)
  const dir = path.join(tmp, 'media/demo/analytics')
  const all = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => fs.readFileSync(path.join(f.parentPath, f.name), 'utf8')).join('')
  assert.match(all, /appmsgpublish/)
  assert.doesNotMatch(all, /FAKE123|token=/)
})
