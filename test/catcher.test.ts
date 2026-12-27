// 收进参考库，从抓请求到写进库：真的 Studio + 一个会检查 Referer 的假网站，chrome.* 用假的。
// 有 ffmpeg 时用真视频，并检查音画合并；没有就用随机字节，只检查传输。
import { test, beforeAll, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const STUDIO_DIR = fileURLToPath(new URL('../studio/', import.meta.url))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-catcher-'))
const refs = path.join(tmp, 'omni', 'references', 'market')
const site = path.join(tmp, 'site')
fs.mkdirSync(site, { recursive: true })
fs.mkdirSync(refs, { recursive: true })
const has = (bin) => {
  try {
    execFileSync(bin, ['-version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}
const FF = has('ffmpeg') && has('ffprobe')
const ff = (...args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { cwd: site })
const tracks = (file) =>
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file], { encoding: 'utf8' }).split(/\s+/).filter(Boolean).map((s) => s.replace(/,$/, '')).sort().join('+')

const PAGE = 'https://www.example-video.com/watch?v=1'
const STUDIO_PORT = 20000 + (process.pid % 20000)
let studio, web, webBase, rule, listeners, sent, page
const realFetch = globalThis.fetch

const event = (name) => ({ addListener: (f) => (listeners[name] = f), removeListener() {}, hasListener: () => false })
listeners = {}
sent = []
const session = {}
globalThis.chrome = {
  runtime: { id: 'testid', onMessage: event('message'), getPlatformInfo() {}, sendMessage: async (m) => void sent.push(m) },
  storage: { session: { get: async (k) => ({ [k]: session[k] }), set: async (o) => void Object.assign(session, structuredClone(o)) } },
  webRequest: { onResponseStarted: event('response') },
  permissions: { onAdded: event('perm') },
  tabs: { onRemoved: event('removed') },
  scripting: { executeScript: async () => [{ result: page }] },
  declarativeNetRequest: { updateSessionRules: async ({ addRules }) => void (rule = addRules?.[0]) },
}
// 浏览器会做的两件事：给 Studio 的请求带上插件的 Origin；按规则改写发给网站的 Referer
globalThis.fetch = ((url: any, opts: RequestInit = {}) => {
  const headers = new Headers(opts.headers)
  if (String(url).startsWith('http://127.0.0.1:24900')) {
    headers.set('origin', 'chrome-extension://testid')
    return realFetch(String(url).replace(':24900', `:${STUDIO_PORT}`), { ...opts, headers })
  }
  for (const h of rule?.action.requestHeaders || []) headers.set(h.header, h.value)
  return realFetch(url, { ...opts, headers })
}) as typeof fetch

const ask = (message: any): Promise<any> => new Promise((resolve) => listeners.message(message, {}, resolve))
const respond = (url, type, extra = {}) =>
  listeners.response({ tabId: 7, type: 'xmlhttprequest', statusCode: 200, url, responseHeaders: [{ name: 'Content-Type', value: type }, { name: 'Content-Length', value: '500000' }], ...extra })
async function save(choices, title) {
  assert.deepEqual(await ask({ type: 'CATCHER_SAVE', payload: { page, choices, title, notes: 'n', projects: ['kitchen', '../x'] } }), { ok: true })
  for (let i = 0; i < 600; i++) {
    const { job } = await ask({ type: 'CATCHER_JOB_STATUS' })
    if (job.status !== 'running') return job
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('太久')
}
const entry = (job) => path.join(refs, job.result.entryName)
const metaOf = (job) => JSON.parse(fs.readFileSync(path.join(entry(job), 'meta.json'), 'utf8'))

beforeAll(async () => {
  if (FF) {
    ff('-f', 'lavfi', '-i', 'testsrc=s=320x180:d=6:r=15', '-f', 'lavfi', '-i', 'sine=d=6', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', 'full.mp4')
    ff('-i', 'full.mp4', '-an', '-c', 'copy', 'v.mp4')
    ff('-i', 'full.mp4', '-vn', '-c', 'copy', 'a.m4a')
    const key = crypto.randomBytes(16)
    fs.writeFileSync(path.join(site, 'k.key'), key)
    fs.writeFileSync(path.join(site, 'info'), 'k.key\nk.key\n')
    ff('-i', 'full.mp4', '-c', 'copy', '-hls_time', '2', '-hls_list_size', '0', '-hls_key_info_file', 'info', 'enc.m3u8')
    for (const [src, n] of [['v.mp4', 'fv'], ['a.m4a', 'fa']]) ff('-i', src, '-c', 'copy', '-hls_time', '2', '-hls_list_size', '0', '-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', `${n}-init.mp4`, `${n}.m3u8`)
  } else {
    fs.writeFileSync(path.join(site, 'full.mp4'), crypto.randomBytes(9_500_000))
    const key = crypto.randomBytes(16)
    fs.writeFileSync(path.join(site, 'k.key'), key)
    let list = '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:5\n#EXT-X-KEY:METHOD=AES-128,URI="k.key"\n'
    const plain = []
    for (let i = 0; i < 3; i++) {
      const iv = Buffer.alloc(16)
      iv.writeUInt32BE(5 + i, 12)
      const body = crypto.randomBytes(300_000)
      plain.push(body)
      const c = crypto.createCipheriv('aes-128-cbc', key, iv)
      fs.writeFileSync(path.join(site, `s${i}.ts`), Buffer.concat([c.update(body), c.final()]))
      list += `#EXTINF:2,\ns${i}.ts\n`
    }
    fs.writeFileSync(path.join(site, 'plain'), Buffer.concat(plain))
    fs.writeFileSync(path.join(site, 'enc.m3u8'), `${list}#EXT-X-ENDLIST\n`)
  }
  fs.writeFileSync(path.join(site, 'master.m3u8'), '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",DEFAULT=YES,URI="fa.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=320x180,AUDIO="a"\nfv.m3u8\n')
  fs.writeFileSync(path.join(site, 'live.m3u8'), '#EXTM3U\n#EXTINF:2,\ns0.ts\n')
  fs.writeFileSync(path.join(site, 'drm.m3u8'), '#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://x",KEYFORMAT="com.apple.streamingkeydelivery"\n#EXTINF:2,\ns0.ts\n#EXT-X-ENDLIST\n')
  fs.writeFileSync(path.join(site, 'cover.jpg'), crypto.randomBytes(60_000))

  web = http.createServer((req, res) => {
    if (req.headers.referer !== 'https://www.example-video.com/') return res.writeHead(403).end()
    const file = path.join(site, path.basename(req.url.split('?')[0]))
    if (req.url.startsWith('/slow')) return void res.writeHead(200, { 'content-type': 'video/mp4' }).write('x')
    if (!fs.existsSync(file)) return res.writeHead(404).end()
    res.writeHead(200, { 'content-type': file.endsWith('.jpg') ? 'image/jpeg' : 'video/mp4', 'content-length': fs.statSync(file).size })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise((r) => web.listen(0, '127.0.0.1', r))
  webBase = `http://127.0.0.1:${web.address().port}`
  page = { title: '(3) 测试 / 视频 - YouTube', url: PAGE, source: 'Example', author: '某人', description: 'd', poster: `${webBase}/cover.jpg`, playing: '', hasVideo: true, images: [] }

  studio = spawn('node', ['server.mjs'], { cwd: STUDIO_DIR, env: { ...process.env, OOOMNI_HOME: path.join(tmp, 'omni'), PORT: String(STUDIO_PORT), OOOMNI_EXTENSION_ID: 'testid' }, stdio: 'ignore' })
  for (let i = 0; i < 100; i++) {
    if (await realFetch(`http://127.0.0.1:${STUDIO_PORT}/api/references`).then((r) => r.ok, () => false)) break
    await new Promise((r) => setTimeout(r, 100))
  }
  await import('../extension/catcher.js')
})
afterAll(() => {
  studio?.kill()
  web?.closeAllConnections()
  web?.close()
  fs.rmSync(tmp, { recursive: true, force: true })
})

const file = (name, ext) => ({ kind: 'video', label: name, parts: [{ type: 'file', url: `${webBase}/${name}`, ext }] })
const hls = (name) => ({ kind: 'video', label: name, parts: [{ type: 'hls', url: `${webBase}/${name}` }] })

test('同一条帖子换了网址参数也认得，不同的帖子不会混', async () => {
  const { pageKey, platformOf } = await import('../extension/read-post.js')
  assert.equal(pageKey('https://www.xiaohongshu.com/explore/a1?xsec_token=1'), pageKey('https://www.xiaohongshu.com/explore/a1?xsec_token=2'))
  assert.notEqual(pageKey('https://www.youtube.com/watch?v=a'), pageKey('https://www.youtube.com/watch?v=b'))
  assert.notEqual(pageKey('https://e.com/?id=1'), pageKey('https://e.com/?id=2'))
  assert.deepEqual(['https://www.rednote.com/x', 'https://mp.weixin.qq.com/s/a', 'https://x.com/a', 'https://netflix.com/', 'https://notx.com/', 'https://jp.pinterest.com/pin/1/', 'https://www.pinterest.co.uk/', 'https://pinterest.example.com/'].map(platformOf), ['xhs', 'wechat', 'x', null, null, 'pinterest', 'pinterest', null])
})

test('帖子的作者、正文和数字一起存进参考库', async () => {
  const old = page
  page = { ...page, platform: 'youtube', text: '正文\n第二行', date: '1天前', stats: { views: 12000, likes: 34, bad: 5, shares: -1 } }
  const job = await save([], '带数据的帖子')
  page = old
  assert.equal(job.status, 'done', job.message)
  assert.deepEqual(job.result.warnings, [])
  const { post } = metaOf(job)
  assert.deepEqual({ ...post, capturedAt: 0 }, { platform: 'youtube', author: '某人', text: '正文\n第二行', publishedAt: '1天前', stats: { views: 12000, likes: 34 }, capturedAt: 0 })
  const list = await realFetch(`http://127.0.0.1:${STUDIO_PORT}/api/references`).then((r) => r.json())
  const r = list.marketReferences.find((x) => x.entryName === job.result.entryName)
  assert.deepEqual([r.platform, r.author, r.stats.likes], ['youtube', '某人', 34])
})

test('只留下媒体请求，并去重、去掉分片和范围参数', async () => {
  const { classify } = await import('../extension/catcher.js')
  const c = (url: string, type: string, extra?: any) => classify({ url, type: 'xmlhttprequest', statusCode: 200, responseHeaders: [{ name: 'content-type', value: type }], ...extra })
  assert.equal(c('https://a.com/x.js', 'text/javascript'), null)
  assert.equal(c('https://a.com/seg1.ts', 'video/mp2t'), null)
  assert.equal(c('https://a.com/v.mp4', 'text/html'), null)
  assert.equal(c('https://a.com/v', 'video/mp4').ext, 'mp4')
  assert.equal(c('https://a.com/v.m3u8?x=1', 'application/octet-stream').kind, 'hls')
  assert.equal(c('https://s.cdninstagram.com/v.mp4?a=1&bytestart=0&byteend=9', 'video/mp4').url, 'https://s.cdninstagram.com/v.mp4?a=1')
  assert.equal(c('https://a.com/ding.mp3', 'audio/mpeg', { responseHeaders: [{ name: 'content-type', value: 'audio/mpeg' }, { name: 'content-length', value: '3000' }] }), null)
})

test('清单：B 站音画配成一对，换页后清空', async () => {
  for (const n of ['30064', '30280', '30080', '30280']) await respond(`https://cdn.bilivideo.com/up/1/2/555/555-1-${n}.m4s?t=${Math.random()}`, 'video/mp4')
  let r = await ask({ type: 'CATCHER_LIST', tabId: 7 })
  assert.equal(r.ok, true, r.error)
  assert.equal(r.page.title, '测试 / 视频')
  assert.equal(r.media.length, 1)
  assert.equal(r.media[0].label, '视频 + 声音')
  assert.match(r.media[0].parts[0].url, /30080/)
  assert.match(r.media[0].parts[1].url, /30280/)
  await listeners.response({ tabId: 7, type: 'main_frame', url: PAGE, statusCode: 200 })
  r = await ask({ type: 'CATCHER_LIST', tabId: 7 })
  assert.equal(r.media.length, 0)
})

test('收一个 mp4：文件、封面、meta 都对，Studio 能列出来', async () => {
  const job = await save([file('full.mp4', 'mp4')], '测试 视频')
  assert.equal(job.status, 'done', job.message)
  const meta = metaOf(job)
  assert.deepEqual(meta.projects, ['kitchen'])
  assert.equal(meta.id, 'ref-测试-视频')
  assert.equal(meta.file, 'demo.mp4')
  assert.equal(meta.url, PAGE)
  assert.equal(meta.source, 'Example · 某人')
  assert.deepEqual(meta.tags, ['待拆解'])
  assert.deepEqual(fs.readFileSync(path.join(entry(job), 'demo.mp4')), fs.readFileSync(path.join(site, 'full.mp4')))
  assert.ok(fs.existsSync(path.join(entry(job), 'poster.jpg')))
  assert.equal(rule, undefined, 'Referer 规则用完要撤掉')
  const list = await (await realFetch(`http://127.0.0.1:${STUDIO_PORT}/api/references`)).json()
  assert.equal(list.marketReferences[0].pageUrl, PAGE)
  assert.equal((await ask({ type: 'CATCHER_LIST', tabId: 7 })).already, '测试 视频')
  assert.equal((await save([file('full.mp4', 'mp4')], '测试 视频')).result.entryName, 'ref-测试-视频-2')
})

test('加密的 m3u8 能解开并拼好', async () => {
  const job = await save([hls('enc.m3u8')], 'hls')
  assert.equal(job.status, 'done', job.message)
  if (FF) assert.equal(tracks(path.join(entry(job), 'demo.mp4')), 'audio+video')
  else assert.deepEqual(fs.readFileSync(path.join(entry(job), 'demo.ts')), fs.readFileSync(path.join(site, 'plain')))
})

test.skipIf(!FF)('分开的画面和声音会合并', async () => {
  const pair = await save([file('v.mp4', 'm4s'), { kind: 'audio', parts: [{ type: 'file', url: `${webBase}/a.m4a`, ext: 'm4a' }] }], 'pair')
  assert.equal(pair.status, 'done', pair.message)
  assert.deepEqual([pair.result.files, pair.result.warnings], [['demo.mp4'], []])
  assert.equal(tracks(path.join(entry(pair), 'demo.mp4')), 'audio+video')
  const master = await save([hls('master.m3u8')], 'master')
  assert.equal(master.status, 'done', master.message)
  assert.equal(tracks(path.join(entry(master), 'demo.mp4')), 'audio+video')
  const mute = await save([file('v.mp4', 'mp4')], 'mute')
  assert.match(mute.result.warnings.join(), /没有声音/)
})

test('只存链接和封面', async () => {
  const job = await save([], 'link')
  assert.equal(job.status, 'done', job.message)
  assert.equal(metaOf(job).kind, 'image')
  assert.deepEqual(metaOf(job).projects, ['kitchen'])
})

test('失败和取消不留半成品', async () => {
  const n = () => fs.readdirSync(refs).length
  const was = n()
  assert.match((await save([hls('live.m3u8')], 'x')).message, /直播/)
  assert.match((await save([hls('drm.m3u8')], 'x')).message, /版权保护/)
  assert.match((await save([file('none.mp4', 'mp4')], 'x')).message, /404/)
  const slow = save([file('slow.mp4', 'mp4')], 'x')
  await new Promise((r) => setTimeout(r, 300))
  await ask({ type: 'CATCHER_CANCEL' })
  assert.equal((await slow).status, 'cancelled')
  assert.equal(n(), was)
})

test('别的网页不能往库里写，也不能写到库外面', async () => {
  const u = `http://127.0.0.1:${STUDIO_PORT}/api/collect`
  const as = (origin?: string) => ({ method: 'POST', headers: origin ? { origin } : {} })
  assert.equal((await realFetch(`${u}/start`, as('https://evil.com'))).status, 403)
  assert.equal((await realFetch(`${u}/start`, as())).status, 403)
  const ext = as('chrome-extension://testid')
  const { id } = await (await realFetch(`${u}/start`, ext)).json()
  for (const name of ['../a.mp4', 'a/b.mp4', 'a.sh', 'meta.json']) {
    assert.equal((await realFetch(`${u}/chunk?${new URLSearchParams({ id, name, offset: '0' })}`, { ...ext, body: 'x' })).status, 400, name)
  }
  assert.equal((await realFetch(`${u}/finish?id=../../x`, ext)).status, 404)
  await realFetch(`${u}/cancel?id=${id}`, ext)
  // 网页里的脚本发来的消息不理
  assert.equal(listeners.message({ type: 'CATCHER_SAVE' }, { tab: { id: 1 } }, () => {}), false)
})
