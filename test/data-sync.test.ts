// ooomni data sync：真的命令行、真的 Studio，页面和插件用假的代替。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, test } from 'vitest'
import { createSyncJobs } from '../studio/syncjobs.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-sync-')))
const PORT = 21000 + (process.pid % 20000)
const URL_ = `http://127.0.0.1:${PORT}`
const { OOOMNI_COMMAND, ...rest } = process.env
const env = { ...rest, HOME: tmp, XDG_CONFIG_HOME: '', OOOMNI_HOME: tmp, PORT: String(PORT) }
let studio

const post = (pathname, body) => fetch(URL_ + pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json())
const cli = (...args: string[]): Promise<{ code: number | null; out: string; err: string }> =>
  new Promise((resolve) => {
    const child = spawn('node', ['bin/ooomni.mjs', 'data', ...args], { cwd: root, env })
    let out = ''
    let err = ''
    child.stdout.on('data', (c) => (out += c))
    child.stderr.on('data', (c) => (err += c))
    child.on('close', (code) => resolve({ code, out, err }))
  })
/** 假页面：连上 /api/live，等来一件同步的事 */
const page = (onJob) => {
  const req = http.get(`${URL_}/api/live`, (res) => {
    let text = ''
    res.setEncoding('utf8').on('data', (c) => {
      text += c
      for (let i; (i = text.indexOf('\n\n')) >= 0; text = text.slice(i + 2)) {
        const m = text.slice(0, i).match(/^event: sync-job\ndata: (.*)$/m)
        if (m) onJob(JSON.parse(m[1]))
      }
    })
  })
  req.on('error', () => {})
  return () => req.destroy()
}
const items = (views) => [{ id: 'n1', title: '第一条\n好了\t假装是输出', publishTime: '2026-01-02 10:00', metrics: { views, likes: 3 } }]

beforeAll(async () => {
  const dir = path.join(tmp, 'media/demo')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'account.json'), JSON.stringify({ name: 'Demo', platforms: { xhs: { id: 'u1', name: 'Demo' }, douyin: { id: 'd1', name: 'Demo' }, bilibili: { id: 'b1', name: 'Demo' } } }))
  studio = spawn('node', ['studio/server.mjs'], { cwd: root, env, stdio: 'ignore' })
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${URL_}/api/health`).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('Studio 没有启动')
})
afterAll(() => {
  studio?.kill()
  fs.rmSync(tmp, { recursive: true, force: true })
})

test('同步：两个页面只有一个领到；每个平台各自说成没成，没成的话退出码是 1', async () => {
  const claims = []
  const take = async (job) => {
    if (job.status !== 'waiting') return
    const { ok } = await post('/api/sync-job/report', { id: job.id, status: 'claimed' })
    claims.push(ok)
    if (!ok) return
    await post('/api/sync-job/report', { id: job.id, status: 'running', taskId: 't1' })
    await post('/api/analytics/sync', { projectId: job.projectId, syncedAt: new Date().toISOString(), platforms: { xhs: { account: { id: 'u1', name: 'Demo' }, items: items(100) }, bilibili: { account: { id: '别人', name: '别人的号' }, items: items(9) } } })
    await post('/api/sync-job/report', { id: job.id, status: 'done', message: 'B站：浏览器里登录的是「别人的号」', errors: { douyin: { code: 'login_required', error: '抖音没有登录' } } })
  }
  const close = [page(take), page(take)]
  const r = await cli('sync', '--json')
  close.forEach((f) => f())
  assert.deepEqual(claims.sort(), [false, true])
  assert.equal(r.code, 1, r.err)
  const { status, platforms } = JSON.parse(r.out)
  assert.equal(status, 'done')
  const by = Object.fromEntries(platforms.map((p) => [p.platform, p]))
  assert.deepEqual([by.xhs.ok, by.xhs.posts], [true, 1])
  assert.deepEqual([by.douyin.ok, by.douyin.code], [false, 'login_required'])
  assert.deepEqual([by.bilibili.ok, by.bilibili.code], [false, 'not_saved'])
  assert.match(by.bilibili.error, /别人的号/)
})

test('再同步一次，看得到多了多少；平台上的标题不能多出一行', async () => {
  const close = page(async (job) => {
    if (job.status !== 'waiting') return
    await post('/api/sync-job/report', { id: job.id, status: 'claimed' })
    await post('/api/sync-job/report', { id: job.id, status: 'running', taskId: 't2' })
    await post('/api/analytics/sync', { projectId: job.projectId, syncedAt: new Date().toISOString(), platforms: { xhs: { account: { id: 'u1', name: 'Demo' }, items: items(130) } } })
    await post('/api/sync-job/report', { id: job.id, status: 'done', message: '读到 1 条' })
  })
  const r = await cli('sync', '-p', 'xhs')
  close()
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /好了\t小红书\t1 条作品\t播放 \+30/)
  const shown = JSON.parse((await cli('show', '--json')).out)
  const xhs = shown.platforms.find((p) => p.platform === 'xhs')
  assert.deepEqual([xhs.views, xhs.gained.views, xhs.shares], [130, 30, null])
  assert.deepEqual(shown.daily.days.map((d) => d.value), [30])
  assert.equal((await cli('posts')).out.trim().split('\n').length, 3)
})

test('写错的先拦下来：没连接的平台、没有的账号、别的内容文件夹', async () => {
  assert.match((await cli('sync', '-p', 'youtube')).err, /YouTube还没连接/)
  assert.match((await cli('sync', '-a', 'nobody')).err, /没有账号/)
  assert.match((await post('/api/sync-job', { projectId: 'demo', platforms: ['xhs'], home: '/别处' })).error, /另一个内容文件夹/)
})

test('一次只做一件；没人领、领了没消息都会结束', () => {
  let clock = 0
  const jobs = createSyncJobs({ home: '/h', platformKeys: ['xhs'], hasAccount: () => true, announce: () => {}, now: () => clock })
  const ask = () => jobs.request({ projectId: 'demo', platforms: ['xhs'], home: '/h' })
  const first = ask()
  assert.throws(ask, /已经有一次同步/)
  assert.equal(jobs.report({ id: first.id, status: 'done' } as any).ok, false, '没领就说做完了，不算')
  clock += 11_000
  assert.equal(jobs.report({ id: first.id, status: 'claimed' } as any).ok, false, '命令行走了，页面不能再领')
  assert.equal(jobs.current().status, 'error')
  const second = ask()
  assert.equal(jobs.report({ id: second.id, status: 'claimed' } as any).ok, true)
  assert.equal(jobs.report({ id: first.id, status: 'done' } as any).ok, false, '旧的那件不能改新的')
  clock += 6 * 60_000
  assert.equal(jobs.current().status, 'error')
})
