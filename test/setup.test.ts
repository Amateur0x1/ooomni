// 新用户第一次打开：没有内容文件夹也能打开网页，在网页里选好，原地换成 Studio。
import { test, beforeAll, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-setup-')))
const PORT = 21000 + (process.pid % 20000)
const URL_ = `http://127.0.0.1:${PORT}`
const env: NodeJS.ProcessEnv = { ...process.env, HOME: tmp, USERPROFILE: tmp, XDG_CONFIG_HOME: '', PORT: String(PORT) }
delete env.OOOMNI_HOME
let child

const get = (p: string, opts?: RequestInit) => fetch(URL_ + p, opts).then(async (r) => ({ status: r.status, data: await r.json() }))
const choose = (dir, headers = {}) => get('/api/setup', { method: 'POST', headers, body: JSON.stringify({ path: dir }) })
const until = async (ok) => {
  for (let i = 0; i < 80; i++) {
    const r = await get('/api/health').catch(() => null)
    if (r && ok(r.data)) return
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('等不到')
}

beforeAll(async () => {
  fs.mkdirSync(path.join(tmp, 'old/drafts'), { recursive: true })
  fs.writeFileSync(path.join(tmp, 'old/AGENTS.md'), '我自己写的')
  child = spawn(process.execPath, [path.join(ROOT, 'bin/ooomni.mjs'), 'studio', 'run'], { cwd: tmp, env, stdio: 'ignore' })
  await until((d) => d.setup)
})
afterAll(() => {
  child?.kill()
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('选之前能看文件夹，不合适的位置会说明原因', async () => {
  const home = (await get('/api/setup?path=~')).data
  assert.deepEqual(home.folders, ['old'])
  assert.ok(home.problem)
  assert.ok((await get(`/api/setup?path=${encodeURIComponent(path.join(ROOT, 'studio'))}`)).data.problem)
  assert.equal((await get('/api/setup?path=notes')).status, 400)
  assert.equal((await get('/api/setup?path=/')).data.problem !== '', true)
  assert.equal((await get('/api/projects')).status, 409)
})

test('别的网页不能替用户选，也看不到有哪些文件夹', async () => {
  const headers = { Origin: 'https://evil.example' }
  assert.equal((await choose('~/evil', headers)).status, 403)
  assert.equal((await get('/api/setup?path=~', { headers })).status, 403)
  assert.equal(fs.existsSync(path.join(tmp, 'evil')), false)
})

test('不合适的选不了；选好后同一个网址就是 Studio，原来的文件不变', async () => {
  assert.equal((await choose('~')).status, 400)
  assert.equal((await choose('~/old')).status, 200)
  await until((d) => !d.setup)
  assert.deepEqual((await get('/api/projects')).data.projects, [])
  assert.equal(fs.readFileSync(path.join(tmp, 'old/AGENTS.md'), 'utf8'), '我自己写的')
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, '.config/ooomni/config.json'), 'utf8')).home, path.join(tmp, 'old'))
})
