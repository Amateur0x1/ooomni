// 插件「收进参考库」的接收端：分块写进临时文件夹，收齐后合并音画、补封面、写 meta.json，再改名成正式条目。
//   POST /api/collect/start              {} -> { id }
//   POST /api/collect/chunk?id&name&offset   原始字节，按顺序追加
//   POST /api/collect/finish?id          { title, url, source, author, platform, text, date, stats, notes, tags, files, poster } -> { entryName, ... }
//   POST /api/collect/cancel?id
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const STAGE = '.collect-' // 点开头，参考库扫描时会跳过
const MAX_CHUNK = 16 * 1024 * 1024
const STALE_MS = 24 * 3600 * 1000
const NAME = /^[a-z0-9][\w-]*\.[a-z0-9]{2,5}$/i
const VIDEO = ['.mp4', '.mov', '.webm', '.mkv', '.ts', '.flv', '.m4s']
const AUDIO = ['.m4a', '.mp3', '.aac', '.ogg', '.wav', '.weba']
const IMAGE = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif']

const PLATFORMS = ['xhs', 'douyin', 'wechat', 'bilibili', 'instagram', 'youtube', 'x', 'pinterest']
const STAT_KEYS = ['views', 'likes', 'collects', 'comments', 'shares', 'coins', 'danmaku']

const run = (bin, args) =>
  new Promise((resolve) => {
    execFile(bin, args, { maxBuffer: 1 << 22, timeout: 10 * 60 * 1000 }, (err, stdout, stderr) =>
      resolve({ ok: !err, missing: err?.code === 'ENOENT', stdout, stderr: String(stderr || err?.message || '') }),
    )
  })

// 从 Dock / launchd 启动时 PATH 里常常没有 Homebrew
const tools = {}
async function tool(name) {
  if (tools[name] === undefined) {
    tools[name] = null
    for (const bin of [name, `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`]) {
      if ((await run(bin, ['-version'])).ok) {
        tools[name] = bin
        break
      }
    }
  }
  return tools[name]
}

async function streamsOf(file) {
  const ffprobe = await tool('ffprobe')
  if (!ffprobe) return null
  const r = await run(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file])
  if (!r.ok) return null
  return { video: /video/.test(r.stdout), audio: /audio/.test(r.stdout) }
}

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max)

function slugOf(title) {
  return (
    text(title, 200)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32)
      .replace(/-+$/, '') || 'untitled'
  )
}

function freeName(root, base) {
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base}-${n}`
    if (!fs.existsSync(path.join(root, name))) return name
  }
}

/** 音画分开的两个文件合成一个；单个文件换成浏览器能播的 mp4。做不到就原样留下并说明。 */
async function buildVideo(dir, names, warnings) {
  const media = []
  for (const name of names) media.push({ name, streams: await streamsOf(path.join(dir, name)) })
  const ffmpeg = await tool('ffmpeg')
  const onlyVideo = media.filter((m) => m.streams?.video && !m.streams.audio)
  const onlyAudio = media.filter((m) => m.streams?.audio && !m.streams.video)
  const remux = async (inputs, out) => {
    const tmp = path.join(dir, `tmp-${out}`)
    const r = await run(ffmpeg, [
      '-y', '-v', 'error',
      ...inputs.flatMap((n) => ['-i', path.join(dir, n)]),
      ...(inputs.length > 1 ? ['-map', '0:v:0', '-map', '1:a:0'] : ['-map', '0:v?', '-map', '0:a?']),
      '-c', 'copy', '-movflags', '+faststart', tmp,
    ])
    if (!r.ok) {
      fs.rmSync(tmp, { force: true })
      return false
    }
    for (const n of inputs) fs.rmSync(path.join(dir, n))
    fs.renameSync(tmp, path.join(dir, out))
    return true
  }

  if (!ffmpeg && (names.length > 1 || names.some((n) => ['.ts', '.m4s', '.flv'].includes(path.extname(n))))) {
    warnings.push('这台电脑上没有找到 ffmpeg，文件按原样保存，音画没有合并。')
  }
  if (ffmpeg && onlyVideo.length === 1 && onlyAudio.length === 1) {
    if (await remux([onlyVideo[0].name, onlyAudio[0].name], 'demo.mp4')) {
      return ['demo.mp4', ...names.filter((n) => n !== onlyVideo[0].name && n !== onlyAudio[0].name)]
    }
    warnings.push('音画合并失败，两个文件分别保存。')
  } else if (onlyVideo.length && !onlyAudio.length && media.every((m) => !m.streams?.audio)) {
    warnings.push('这个视频里没有声音。声音可能是单独的一条，回到插件里把两条一起勾上再收一次。')
  }

  const out = []
  for (const [i, name] of names.entries()) {
    const ext = path.extname(name).toLowerCase()
    const base = i === 0 ? 'demo' : `demo-${i + 1}`
    if (ffmpeg && ['.ts', '.m4s', '.flv', '.mkv'].includes(ext) && (await remux([name], `${base}.mp4`))) {
      out.push(`${base}.mp4`)
      continue
    }
    const final = `${base}${ext === '.m4s' ? '.mp4' : ext}`
    if (final !== name) fs.renameSync(path.join(dir, name), path.join(dir, final))
    out.push(final)
  }
  return out
}

async function finish(root, id, dir, body) {
  const warnings = []
  const given = (Array.isArray(body.files) ? body.files : []).filter((n) => NAME.test(n) && fs.existsSync(path.join(dir, n)))
  const of = (exts) => given.filter((n) => exts.includes(path.extname(n).toLowerCase()))
  const videos = of(VIDEO)
  const audios = of(AUDIO)
  const images = of(IMAGE)

  let files
  if (videos.length) files = [...(await buildVideo(dir, [...videos, ...audios], warnings)), ...images]
  else files = [...images, ...audios]

  const kind = videos.length ? 'video' : images.length ? 'image' : audios.length ? 'audio' : 'text'

  // 封面：网页给的那张；没有就从视频里截一帧
  let hasPoster = false
  if (body.poster && NAME.test(body.poster) && fs.existsSync(path.join(dir, body.poster))) {
    const ext = path.extname(body.poster).toLowerCase().replace('.jpeg', '.jpg')
    if (['.jpg', '.png', '.webp'].includes(ext)) {
      fs.renameSync(path.join(dir, body.poster), path.join(dir, `poster${ext}`))
      hasPoster = true
    } else fs.rmSync(path.join(dir, body.poster))
  }
  if (!hasPoster && kind === 'video' && (await tool('ffmpeg'))) {
    for (const at of ['1', '0']) {
      const poster = path.join(dir, 'poster.jpg')
      await run(await tool('ffmpeg'), ['-y', '-v', 'error', '-ss', at, '-i', path.join(dir, files[0]), '-frames:v', '1', '-vf', "scale='min(1280,iw)':-2", '-q:v', '3', poster])
      if (fs.existsSync(poster) && fs.statSync(poster).size > 0) break
      fs.rmSync(poster, { force: true })
    }
  }

  const title = text(body.title, 200) || '未命名参考'
  const entryName = freeName(root, `ref-${slugOf(title)}`)
  // 从帖子上读到的：作者、正文、公开显示的数字
  const stats = Object.fromEntries(STAT_KEYS.map((k) => [k, body.stats?.[k]]).filter(([, v]) => Number.isFinite(v) && v >= 0))
  const post = body.stats && typeof body.stats === 'object' && PLATFORMS.includes(body.platform)
    ? { platform: body.platform, author: text(body.author, 60), text: text(body.text, 8000), publishedAt: text(body.date, 40), stats, capturedAt: new Date().toISOString() }
    : null
  const pageUrl = /^https?:\/\//.test(body.url || '') ? text(body.url, 2000) : ''
  const meta = {
    id: entryName,
    title,
    category: kind === 'video' ? '视频/动效' : kind === 'image' ? '封面/海报' : '文案/结构',
    kind,
    file: files[0] || null,
    source: [text(body.source, 60), text(body.author, 60)].filter(Boolean).join(' · '),
    url: pageUrl,
    projects: (Array.isArray(body.projects) ? body.projects : []).filter((p) => /^[\w-]{1,60}$/.test(p)).slice(0, 20),
    tags: [...new Set(['待拆解', ...(Array.isArray(body.tags) ? body.tags : []).map((t) => text(t, 30))].filter(Boolean))].slice(0, 20),
    takeaways: [],
    notes: text(body.notes, 4000),
    ...(post && { post }),
    createdAt: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n')
  fs.renameSync(dir, path.join(root, entryName))
  return { ok: true, id, entryName, title, kind, files, warnings, post: Boolean(post) }
}

const readJson = (req) =>
  new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (c) => {
      body += c
      if (body.length > 1 << 20) reject(new Error('内容太大'))
    })
    req.on('error', reject)
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'))
      } catch (err) {
        reject(err)
      }
    })
  })

const readBytes = (req) =>
  new Promise((resolve, reject) => {
    const parts = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_CHUNK) reject(new Error('分块太大'))
      else parts.push(c)
    })
    req.on('error', reject)
    req.on('end', () => resolve(Buffer.concat(parts)))
  })

/** 处理 /api/collect/*；不是这里的路径就返回 false。 */
export function handleCollect(req, res, pathname, params, root) {
  if (!pathname.startsWith('/api/collect/')) return false
  const send = (code, data) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  // 只收浏览器插件发来的，别的网页不能往库里写东西
  if (req.method !== 'POST' || !String(req.headers.origin || '').startsWith('chrome-extension://')) {
    send(403, { error: '只接受 Ooomni 插件的请求' })
    return true
  }
  const action = pathname.slice('/api/collect/'.length)
  ;(async () => {
    if (action === 'start') {
      fs.mkdirSync(root, { recursive: true })
      for (const d of fs.readdirSync(root)) {
        // 浏览器中途关掉留下的半成品
        if (/^\.collect-[0-9a-f]{16}$/.test(d) && Date.now() - fs.statSync(path.join(root, d)).mtimeMs > STALE_MS) {
          fs.rmSync(path.join(root, d), { recursive: true, force: true })
        }
      }
      const id = crypto.randomBytes(8).toString('hex')
      fs.mkdirSync(path.join(root, STAGE + id))
      return send(200, { ok: true, id })
    }
    const id = params.get('id') || ''
    const dir = path.join(root, STAGE + id)
    if (!/^[0-9a-f]{16}$/.test(id) || !fs.existsSync(dir)) return send(404, { error: '这次收藏已经结束或取消' })
    if (action === 'chunk') {
      const name = params.get('name') || ''
      if (!NAME.test(name) || ![...VIDEO, ...AUDIO, ...IMAGE].includes(path.extname(name).toLowerCase())) {
        return send(400, { error: `不支持的文件：${name}` })
      }
      const file = path.join(dir, name)
      const bytes = await readBytes(req)
      const size = fs.existsSync(file) ? fs.statSync(file).size : 0
      if (Number(params.get('offset')) !== size) return send(409, { error: '分块顺序不对', size })
      fs.appendFileSync(file, bytes)
      return send(200, { ok: true, size: size + bytes.length })
    }
    if (action === 'finish') return send(200, await finish(root, id, dir, await readJson(req)))
    if (action === 'cancel') {
      fs.rmSync(dir, { recursive: true, force: true })
      return send(200, { ok: true })
    }
    return send(404, { error: '没有这个接口' })
  })().catch((err) => send(400, { error: String(err?.message || err) }))
  return true
}
