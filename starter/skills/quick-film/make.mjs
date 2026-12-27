#!/usr/bin/env node
// 预览、截图、导出一条短片。只要 Node 20 和 Chrome（或 Edge），不用装别的。
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HERE = import.meta.dirname, args = process.argv.slice(2), opt = {}, rest = []
for (let i = 0; i < args.length; i++) args[i].startsWith('--') ? (opt[args[i].slice(2)] = args[i + 1]?.startsWith('--') ? true : args[++i] ?? true) : rest.push(args[i])
const [mode, file, target] = rest
if (!['preview', 'shot', 'export'].includes(mode) || !file) {
  console.log(`用法：
  node make.mjs preview <film.json>                      在浏览器里看，能拖进度条
  node make.mjs shot    <film.json> <输出文件夹>          每段截一张图，检查文字和排版
  node make.mjs export  <film.json> <输出.mp4>            导出成片
选项：--ratio 3:4|9:16|16:9   --t 1.5,6   截指定的秒数   --chrome <路径>`); process.exit(mode ? 1 : 0)
}
const film = path.resolve(file), dir = path.dirname(film)
if (!fs.existsSync(film)) { console.error('没有这个文件：' + film); process.exit(1) }
// 声音按 audio/… 找：从 film.json 和 skill 所在位置往上，找到内容文件夹
const roots = [dir]; for (const from of [dir, HERE]) for (let d = from; d !== path.dirname(d); d = path.dirname(d)) if (fs.existsSync(path.join(d, 'audio'))) roots.push(d)
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg' }
const within = (root, rel) => { const p = path.resolve(root, rel); return p.startsWith(root + path.sep) && TYPE[path.extname(p).toLowerCase()] && fs.existsSync(p) ? p : null }
const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1'), p = decodeURIComponent(u.pathname)
  const send = (f) => { if (!f) { res.writeHead(404); return res.end() } res.writeHead(200, { 'content-type': TYPE[path.extname(f).toLowerCase()], 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(res) }
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) { res.writeHead(403); return res.end() }
  if (p === '/film.json') { let body; try { body = JSON.stringify(JSON.parse(fs.readFileSync(film, 'utf8'))) } catch (e) { body = JSON.stringify({ error: '格式不对，' + e.message }) } res.writeHead(200, { 'content-type': TYPE['.json'], 'cache-control': 'no-store' }); return res.end(body) }
  if (p.startsWith('/film/')) return send(within(dir, p.slice(6)))
  if (p === '/asset') { for (const r of roots) { const f = within(r, u.searchParams.get('path') || ''); if (f) return send(f) } return send(null) }
  send(within(path.join(HERE, 'engine'), p === '/' ? 'index.html' : p.slice(1)))
})
await new Promise((r) => server.listen(+opt.port || 0, '127.0.0.1', r))
const query = opt.ratio ? '?ratio=' + encodeURIComponent(opt.ratio) : '', url = `http://127.0.0.1:${server.address().port}/${query}`

if (mode === 'preview') console.log(`打开 ${url}\n改了 film.json 就刷新页面。看完按 Ctrl+C 关掉。`)
else {
  if (!target) { console.error('还要写上输出到哪里'); process.exit(1) }
  const found = [opt.chrome, process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ...['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].flatMap((k) => process.env[k] ? [path.join(process.env[k], 'Google/Chrome/Application/chrome.exe'), path.join(process.env[k], 'Microsoft/Edge/Application/msedge.exe')] : []),
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'].find((p) => typeof p === 'string' && fs.existsSync(p))
  if (!found) { console.error('没找到 Chrome 或 Edge。装一个，或者用 --chrome 写上它的路径'); process.exit(1) }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'quick-film-')), wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const chrome = spawn(found, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', 'about:blank'], { stdio: 'ignore' })
  const finish = async (code) => { try { ws?.send(JSON.stringify({ id: 0, method: 'Browser.close' })) } catch {} await Promise.race([new Promise((r) => chrome.once('exit', r)), wait(3000)]); chrome.kill('SIGKILL'); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }) } catch {} process.exit(code) }
  let ws, page
  process.on('SIGINT', () => finish(130))
  try {
    const portFile = path.join(profile, 'DevToolsActivePort')
    for (let i = 0; i < 100 && !page; i++) { await wait(200); try { const port = fs.readFileSync(portFile, 'utf8').split('\n')[0]; page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page') } catch {} }
    if (!page) throw new Error('浏览器没有启动起来')
    // Node 20 没有自带 WebSocket，用 DevTools 时自己接
    ws = await connect(page.webSocketDebuggerUrl); let id = 0; const pending = new Map(), closed = new Promise((_, no) => ws.onclose(() => no(new Error('浏览器中途关掉了，可能是内存不够')))); closed.catch(() => {})
    ws.onmessage((s) => { const d = JSON.parse(s); pending.get(d.id)?.(d); pending.delete(d.id) })
    const call = (method, params = {}) => Promise.race([closed, new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })])
    const run = async (expression) => { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), x = r.result?.exceptionDetails; if (r.error || x) throw new Error(r.error?.message || (x.exception?.description || x.text).split('\n')[0].replace(/^Error: /, '')); return r.result.result.value }
    const save = async (name, out) => { const n = await run(`${name}.size`), fd = fs.openSync(out, 'w'); for (let a = 0; a < n; a += 3e6) fs.writeSync(fd, Buffer.from(await run(`${name}.slice(${a},${a + 3e6}).arrayBuffer().then(b=>{b=new Uint8Array(b);let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode.apply(null,b.subarray(i,i+32768));return btoa(s)})`), 'base64')); fs.closeSync(fd) }
    await call('Page.enable'); await call('Page.navigate', { url })
    for (let i = 0; !(await run(`location.href.startsWith('http')&&document.readyState==='complete'&&!!window.ready`)); i++) { if (i > 100) throw new Error('页面没有打开'); await wait(100) }
    const info = await run('window.ready')
    if (mode === 'shot') {
      const out = path.resolve(target); fs.mkdirSync(out, { recursive: true })
      const times = opt.t ? String(opt.t).split(',').map(Number) : info.scenes.map(([, a, d]) => a + d - .45)
      for (const [i, t] of times.entries()) { if (!Number.isFinite(t)) throw new Error('--t 写成 1.5,6 这样'); await run(`render(${t});new Promise(r=>cv.toBlob(b=>{window.SHOT=b;r(1)},'image/jpeg',.9))`); const f = path.join(out, `${String(i + 1).padStart(2, '0')}-${t.toFixed(1)}s.jpg`); await save('SHOT', f); console.log(f) }
      console.log(`全片 ${info.seconds.toFixed(1)} 秒：` + info.scenes.map(([k, a, d]) => `${k} ${a}–${+(a + d).toFixed(2)}`).join('，'))
    } else {
      const out = path.resolve(target); fs.mkdirSync(path.dirname(out), { recursive: true })
      await run(`window.DONE=0;window.JOB=exportMp4(k=>{DONE=Math.min(k,1)}).then(r=>{window.FILM=r.blob;window.INFO=r.info;DONE=2},e=>{window.BAD=e.message;DONE=3});0`)
      let p; while ((p = await run('DONE')) < 2) { if (process.stdout.isTTY) process.stdout.write(`\r导出 ${Math.round(p * 100)}%`); await wait(500) } if (process.stdout.isTTY) process.stdout.write('\r')
      if (p === 3) throw new Error(await run('BAD'))
      const part = out + '.part'; await save('FILM', part); fs.renameSync(part, out); const q = await run('INFO')
      console.log(`好了：${out}\n${q.width}×${q.height}，${q.seconds.toFixed(1)} 秒，${q.frames} 帧，${(fs.statSync(out).size / 1e6).toFixed(1)} MB，声音 ${q.audio}`)
    }
    await finish(0)
  } catch (e) { console.error('没做成：' + e.message); await finish(1) }
}

// 很小的 WebSocket 客户端：只连本机的 Chrome
async function connect(address) {
  const { request } = await import('node:http'), { randomBytes } = await import('node:crypto'), u = new URL(address)
  const sock = await new Promise((ok, no) => { const r = request({ host: u.hostname, port: u.port, path: u.pathname, headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Key': randomBytes(16).toString('base64'), 'Sec-WebSocket-Version': 13 } }); r.on('upgrade', (_, s) => ok(s)); r.on('response', () => no(new Error('连不上浏览器'))); r.on('error', no); r.end() })
  let buf = Buffer.alloc(0), parts = [], get = () => {}, gone = () => {}
  const write = (op, body) => { const n = body.length, h = n < 126 ? Buffer.from([128 | op, 128 | n]) : n < 65536 ? Buffer.from([128 | op, 254, n >> 8, n & 255]) : Buffer.concat([Buffer.from([128 | op, 255]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b })()]), m = randomBytes(4), o = Buffer.from(body); for (let i = 0; i < n; i++) o[i] ^= m[i & 3]; sock.write(Buffer.concat([h, m, o])) }
  sock.on('data', (d) => { buf = Buffer.concat([buf, d]); for (;;) { if (buf.length < 2) return; let n = buf[1] & 127, at = 2; if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4 } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); at = 10 } if (buf.length < at + n) return
    const op = buf[0] & 15, end = buf[0] & 128, body = buf.subarray(at, at + n); buf = buf.subarray(at + n); if (op === 9) write(10, body); else if (op < 3) { parts.push(body); if (end) { const s = Buffer.concat(parts).toString(); parts = []; get(s) } } } })
  sock.on('close', () => gone()); sock.on('error', () => gone())
  return { send: (s) => write(1, Buffer.from(s)), onmessage: (f) => { get = f }, onclose: (f) => { gone = f } }
}
