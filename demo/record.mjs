// 录演示视频：在一个全新的 Chrome 里真的操作一遍，再合成 mp4 和 README 里用的动图。
//   node demo/record.mjs [输出文件夹]      需要 Chrome 和 ffmpeg，先 npm run build
// 用的是临时文件夹、临时浏览器资料和编出来的账号，不碰你自己的内容和正在用的 Studio。
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { coverHtml, POSTS, seedAccount } from './seed.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'docs'))
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = 24950
const SITE = `http://127.0.0.1:${PORT}`
let W = 1440 // 页面有多宽；窄一点，录出来的字就大一点
let H = 810
const tmp = fs.realpathSync(fs.mkdtempSync('/tmp/ooomni-demo-'))
const home = path.join(tmp, 'home')
const app = path.join(home, 'ooomni')
const content = path.join(home, 'ooomni-content')
const frames = path.join(tmp, 'frames')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const children = []
const cleanup = () => {
  for (const c of children) c.kill('SIGKILL')
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
process.on('exit', cleanup)
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1))

// ---- 一份干净的程序：插件只认固定端口，这里换成录制用的 ----
fs.mkdirSync(path.join(home, 'Movies'), { recursive: true })
fs.mkdirSync(path.join(home, 'Documents'))
fs.mkdirSync(frames)
for (const name of ['bin', 'src', 'studio', 'extension', 'package.json'])
  fs.cpSync(path.join(ROOT, name), path.join(app, name), { recursive: true, filter: (f) => !/node_modules|studio\/src/.test(path.relative(ROOT, f)) })
for (const name of fs.readdirSync(path.join(app, 'extension'))) {
  const file = path.join(app, 'extension', name)
  if (/\.(js|json)$/.test(name)) fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('24900', String(PORT)))
}
const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: '', PORT: String(PORT), OOOMNI_COMMAND: '', OOOMNI_SKILLS: '', OOOMNI_EXTENSION_ID: '' }
delete env.OOOMNI_HOME
const cli = (...args) => spawnSync(process.execPath, [path.join(app, 'bin/ooomni.mjs'), ...args], { env, cwd: home, encoding: 'utf8' }).stdout.trimEnd()
children.push(spawn(process.execPath, [path.join(app, 'bin/ooomni.mjs'), 'studio', 'run'], { env, cwd: home, stdio: ['ignore', 'inherit', 'inherit'] }))

// ---- Chrome，用管道说话，不开端口 ----
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', `--user-data-dir=${path.join(tmp, 'chrome')}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--lang=zh-CN', '--disable-background-networking', `--window-size=${W},${H}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] })
children.push(chrome)
const waiting = new Map()
const events = []
let seq = 0
let buffer = ''
chrome.stdio[4].setEncoding('utf8').on('data', (d) => {
  buffer += d
  for (let i; (i = buffer.indexOf('\0')) >= 0; buffer = buffer.slice(i + 1)) {
    const m = JSON.parse(buffer.slice(0, i))
    if (m.id) {
      const [ok, bad] = waiting.get(m.id)
      waiting.delete(m.id)
      m.error ? bad(new Error(m.error.message)) : ok(m.result)
    } else events.forEach((f) => f(m))
  }
})
let session
const send = (method, params = {}, sessionId = session) =>
  new Promise((ok, bad) => {
    waiting.set(++seq, [ok, bad])
    chrome.stdio[3].write(`${JSON.stringify({ id: seq, method, params, sessionId: sessionId || undefined })}\0`)
  })
const { targetInfos } = await send('Target.getTargets', {}, null)
session = (await send('Target.attachToTarget', { targetId: targetInfos.find((t) => t.type === 'page').targetId, flatten: true }, null)).sessionId
await send('Page.enable')
await send('Runtime.enable')
const problems = []
events.push((m) => m.method === 'Runtime.exceptionThrown' && problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text))

const js = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
const until = async (what, expression, seconds = 15) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(80)) if (await js(expression).catch(() => false)) return
  throw new Error(`等不到：${what}。页面上是：${await js('document.body.innerText.slice(0, 500)').catch(() => '')}`)
}
const seen = (text) => until(text, `document.body.innerText.includes(${JSON.stringify(text)})`)

// ---- 封面 ----
const covers = {}
await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 1200, deviceScaleFactor: 1, mobile: false })
for (const p of POSTS) {
  const file = path.join(tmp, `${p.id}.html`)
  fs.writeFileSync(file, coverHtml(p))
  await send('Page.navigate', { url: pathToFileURL(file).href })
  await until('封面', `document.readyState === 'complete' && document.querySelector('svg') && document.title !== ${JSON.stringify(p.id)} && location.href.includes(${JSON.stringify(p.id)})`)
  covers[p.id] = Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')
}
/** 录出来总是 1920×1080 */
const view = async (width) => {
  W = width
  H = (width * 9) / 16
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1920 / W, mobile: false })
}
await view(1440)
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })

// ---- 鼠标和字幕：画在页面最上层，换页也还在 ----
const overlay = `(() => {
  const start = () => {
    if (window.__demo) return
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none'
    const root = host.attachShadow({ mode: 'closed' })
    root.innerHTML = '<style>.c{position:absolute;left:0;top:0;transition:transform .55s cubic-bezier(.3,.1,.2,1),opacity .2s;filter:drop-shadow(0 2px 5px #0009)}.c.now{transition:none}.c.down svg{transform:scale(.82)}svg{transition:transform .12s;transform-origin:3px 3px;display:block}.t{position:absolute;left:50%;bottom:2.4vw;transform:translate(-50%,14px);opacity:0;transition:opacity .25s,transform .25s;background:#bdf23a;color:#171c0b;font:600 1.85vw/1.35 -apple-system,"PingFang SC","Noto Sans CJK SC",sans-serif;padding:.85vw 1.9vw;border-radius:999px;box-shadow:0 10px 40px #000a;white-space:nowrap}.t.on{opacity:1;transform:translate(-50%,0)}</style><div class="c now" style="opacity:0"><svg width="30" height="34" viewBox="0 0 30 34"><path d="M3 3v24l6.6-6 4.2 9.6 5-2.2-4.2-9.4H24z" fill="#fff" stroke="#111" stroke-width="2" stroke-linejoin="round"/></svg></div><div class="t"></div>'
    document.documentElement.append(host)
    const c = root.querySelector('.c'), t = root.querySelector('.t')
    let saved = {}
    try { saved = JSON.parse(sessionStorage.demo || '{}') } catch {}
    const keep = (x) => { Object.assign(saved, x); try { sessionStorage.demo = JSON.stringify(saved) } catch {} }
    window.__demo = {
      move: (x, y, now) => { c.classList.toggle('now', !!now); c.style.opacity = 1; c.style.transform = 'translate(' + x + 'px,' + y + 'px)'; keep({ x, y }) },
      hide: () => { c.style.opacity = 0; keep({ x: undefined }) },
      press: (on) => c.classList.toggle('down', on),
      say: (text) => { t.classList.toggle('on', !!text); if (text) t.textContent = text; keep({ text }) },
    }
    if (saved.x !== undefined) __demo.move(saved.x, saved.y, true)
    if (saved.text) __demo.say(saved.text)
  }
  document.documentElement ? start() : addEventListener('DOMContentLoaded', start)
})()`
await send('Page.addScriptToEvaluateOnNewDocument', { source: overlay })

const say = (text = '') => js(`__demo.say(${JSON.stringify(text)})`)
/** 用看得见的文字找元素：最里面、最短的那个 */
const find = async (text, within = 'button, a, input, [role=button], li, h2, td') => {
  const expr = `(() => {
    const t = ${JSON.stringify(text)}
    const hit = [...document.querySelectorAll(${JSON.stringify(within)})].filter((e) => ((e.innerText || '') + ' ' + (e.placeholder || '') + ' ' + (e.getAttribute('aria-label') || '')).includes(t) && e.getBoundingClientRect().width > 0)
      .sort((a, b) => (a.innerText || '').length - (b.innerText || '').length)[0]
    if (!hit) return null
    const r0 = hit.getBoundingClientRect()
    if (r0.top < 0 || r0.bottom > innerHeight) hit.scrollIntoView({ block: 'center' })
    const r = hit.getBoundingClientRect()
    return [r.left + Math.min(r.width / 2, 220), r.top + r.height / 2]
  })()`
  await until(text, `Boolean(${expr})`)
  return js(expr)
}
const move = async (text, within) => {
  const [x, y] = await find(text, within)
  await js(`__demo.move(${x}, ${y})`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await sleep(620)
  return [x, y]
}
const click = async (text, within) => {
  const [x, y] = await move(text, within)
  await js('__demo.press(true)')
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await sleep(110)
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  await js('__demo.press(false)').catch(() => {})
  await sleep(200)
}
const type = async (text, ms = 85) => {
  for (const c of text) {
    await send('Input.insertText', { text: c })
    await sleep(ms)
  }
}
const scroll = (y) => js(`window.scrollTo({ top: ${y}, behavior: 'smooth' })`)
const go = async (p, text) => {
  await send('Page.navigate', { url: `${SITE}${p}` })
  await seen(text)
}
const card = async (body, text) => {
  await view(1440)
  const file = path.join(tmp, `card-${seq}.html`)
  fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0}body{height:100vh;background:#0b0c0a;color:#f5f7f0;font-family:-apple-system,"PingFang SC","Noto Sans CJK SC",sans-serif;display:grid;place-content:center;justify-items:center;text-align:center;gap:22px}img{width:104px}h1{font-size:76px;letter-spacing:-.03em;line-height:1.1}p{font-size:31px;color:#b9bfae}small{font-size:19px;color:#7d8475}b{color:#bdf23a;font-weight:600}pre{width:1010px;text-align:left;background:#141612;border:1px solid #2a2e25;border-radius:18px;padding:34px 38px;font:19px/1.72 ui-monospace,"SF Mono",Menlo,"PingFang SC","Noto Sans CJK SC",monospace;white-space:pre-wrap;color:#cfd5c4}pre div{opacity:0;animation:i .25s forwards}@keyframes i{from{opacity:0;transform:translateY(6px)}to{opacity:1}}</style>${body}`)
  await send('Page.navigate', { url: pathToFileURL(file).href })
  await until('卡片', `location.href.includes(${JSON.stringify(path.basename(file))}) && document.readyState === 'complete' && Boolean(window.__demo)`)
  await say(text)
}
const icon = pathToFileURL(path.join(app, 'studio/dist/icon.svg')).href
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

for (let i = 0; !(await fetch(`${SITE}/api/health`).then((r) => r.ok, () => false)); i++) {
  if (i > 100) throw new Error('Studio 没有启动')
  await sleep(100)
}

// ---- 开录 ----
await card(`<img src="${icon}"><h1>Ooomni</h1><p>一个人的自媒体工作室：<b>AI 干活，你拍板</b></p><small>画面里的账号和数据都是演示用的</small>`)
await sleep(300)
const shots = []
let writing = Promise.resolve()
// 片头不动，Chrome 不一定会给它发帧，所以自己先拍一张
const first = path.join(frames, '00000.jpg')
fs.writeFileSync(first, Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 })).data, 'base64'))
shots.push({ file: first, at: Date.now() / 1000 })
events.push((m) => {
  if (m.method !== 'Page.screencastFrame') return
  void send('Page.screencastFrameAck', { sessionId: m.params.sessionId }).catch(() => {})
  if (m.params.metadata.timestamp < shots[0].at + 0.5) return // 刚开录的那一帧可能是黑的
  const file = path.join(frames, `${String(shots.length).padStart(5, '0')}.jpg`)
  shots.push({ file, at: m.params.metadata.timestamp })
  writing = writing.then(() => fs.promises.writeFile(file, Buffer.from(m.params.data, 'base64')))
})
const marks = []
const mark = (name) => marks.push([name, Date.now() / 1000])
await send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 })
mark('片头')
await sleep(2600)

mark('选文件夹')
await view(1120)
await go('/', '会新建这个文件夹')
await js(`__demo.move(${W / 2}, ${H * 0.8}, true)`)
await say('第一次打开，选一个放内容的文件夹')
await sleep(900)
await click('换个位置')
await sleep(400)
await click('在这里新建')
await sleep(200)
await click('就用这个')
await seen('还没连上插件')

mark('插件')
await say('跟着步骤装上浏览器插件')
await sleep(1000)
await move('加载已解压', 'p')
await sleep(700)
const { id: extension } = await send('Extensions.loadUnpacked', { path: path.join(app, 'extension') }, null)
await seen('下一步：新建账号')
await say('装好以后，页面自己就变了')
await sleep(1500)

mark('新建账号')
await click('下一步：新建账号')
await say('新建你的账号')
await click('例如：周末厨房', 'input')
await type('周末厨房')
await click('例如：kitchen', 'input')
await type('kitchen', 60)
await click('新建', 'button[type=submit]')
await seen('连接器')
await sleep(500)

// 之后用的是攒了一阵子内容的样子
seedAccount(content, SITE)
for (const p of POSTS) for (const dir of ['xhs', 'douyin', 'bilibili']) fs.writeFileSync(path.join(content, 'media/kitchen/posts', p.id, dir, 'cover.png'), covers[p.id])

mark('灵感')
await view(1120)
await go('/topics/kitchen', '便利店食材能做几道菜')
await say('想到什么，先记下来')
await sleep(500)
await click('想到什么', 'input')
await type('冰箱清空计划，做成一个系列')
await sleep(300)
await click('添加', 'button')
await sleep(1700)

mark('AI')
const show = cli('show', 'M05', '-a', 'kitchen')
if (!show.includes('冰箱里只剩两颗鸡蛋')) throw new Error(`ooomni show 的结果不对：${show}`)
const lines = ['<b>你</b>　　帮我把 M05 的文案写好', '', '<b>AI</b>　　先看看这条作品的资料', '<b>$</b> ooomni show M05 -a kitchen', ...show.split('\n').filter(Boolean).slice(0, 9).map((l) => `  ${esc(l)}`), '', '<b>AI</b>　　写好了，三个平台各一份。你看过再发。']
await card(`<pre>${lines.map((l, i) => `<div style="animation-delay:${(i < 1 ? 0.3 : i < 4 ? 1.2 : i < lines.length - 2 ? 1.9 + i * 0.05 : 3.3).toFixed(2)}s">${l || '&nbsp;'}</div>`).join('')}</pre>`, '剩下的交给 AI，它用命令行读资料、写草稿')
await sleep(5200)

mark('作品')
await view(1280)
await go('/projects/kitchen/M05/xhs', '正文内容')
await js(`__demo.move(${W * 0.45}, ${H * 0.6}, true)`)
await say('每个平台一份标题、正文和封面，你来改')
await sleep(1500)
await click('抖音', 'button')
await sleep(1300)
await click('小红书', 'button')
await sleep(500)
await move('发送到小红书', 'button')
await say('插件帮你填好发布页，发布键你自己按')
await sleep(2000)

mark('日历')
await view(1440)
await go('/calendar/kitchen', '发布日历')
await say('什么时候发，一眼看清')
await sleep(900)
await scroll(330)
await sleep(2000)

mark('数据')
await go('/projects/kitchen', '各平台播放')
await say('各平台的数据，合在一起看')
await sleep(1900)
await scroll(520)
await sleep(2100)

mark('片尾')
await card(`<img src="${icon}"><h1>Ooomni</h1><p>免费，开源，内容都在你自己的电脑上</p><p><b>github.com/Amateur0x1/ooomni</b></p>`)
await sleep(3000)
const end = Date.now() / 1000
await send('Page.stopScreencast')
await writing
await send('Extensions.uninstall', { id: extension }, null).catch(() => {})
if (problems.length) throw new Error(`页面报错了：\n${problems.join('\n')}`)

// ---- 合成：浏览器只在画面变化时给一帧，按时间补满 ----
const even = path.join(tmp, 'even')
const list = shots.map((s, i) => `file '${path.join(even, path.basename(s.file))}'\nduration ${Math.max(0.001, (shots[i + 1]?.at ?? end) - s.at).toFixed(4)}`)
fs.writeFileSync(path.join(tmp, 'list.txt'), `${list.join('\n')}\nfile '${path.join(even, path.basename(shots.at(-1).file))}'\n`)
fs.mkdirSync(OUT, { recursive: true })
const ffmpeg = (...args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`ffmpeg：${r.stderr || r.error}`)
}
// 换过页面宽度，每帧大小会差一点。先统一，不然 ffmpeg 会从头计时，丢掉前面的画面
fs.mkdirSync(even)
ffmpeg('-i', path.join(frames, '%05d.jpg'), '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0b0c0a', '-fps_mode', 'passthrough', '-start_number', '0', '-q:v', '2', path.join(even, '%05d.jpg'))
if (fs.readdirSync(even).length !== shots.length) throw new Error(`录了 ${shots.length} 帧，处理后剩 ${fs.readdirSync(even).length} 帧`)
const mp4 = path.join(OUT, 'demo.mp4')
ffmpeg('-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-vf', 'fps=30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4)
const gif = path.join(OUT, 'demo.gif')
ffmpeg('-i', mp4, '-vf', 'fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', gif)
const from = shots[0].at
console.log(JSON.stringify({ mp4, mb: +(fs.statSync(mp4).size / 1e6).toFixed(2), gifMb: +(fs.statSync(gif).size / 1e6).toFixed(2), frames: shots.length, seconds: +(end - from).toFixed(1), marks: marks.map(([n, t]) => [n, +(t - from).toFixed(1)]) }))
process.exit(0)
