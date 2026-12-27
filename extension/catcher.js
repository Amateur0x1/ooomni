// 收进参考库：听网页请求里的媒体，由用户在侧边栏里挑，下载后分块传给本机的 Ooomni。
// 思路来自猫抓（https://github.com/xifangczy/cat-catch），代码是自己写的，没有使用它的源码。
// 不读取 Cookie：下载由浏览器自己带上登录状态，文件只传到 127.0.0.1。
import { checkPlayable, parseM3u8, readSegments } from './hls.js'
import { pageKey, platformOf, readPost } from './read-post.js'

const STUDIO = 'http://127.0.0.1:24900'
const CHUNK = 4 * 1024 * 1024
const MIN_BYTES = 40 * 1024 // 更小的是提示音、空白片段
const MAX_PER_TAB = 60
const RULE_ID = 4190

const EXTS = {
  video: ['mp4', 'webm', 'mov', 'flv', 'mkv', 'm4s'],
  audio: ['m4a', 'mp3', 'aac', 'ogg', 'wav', 'weba'],
  image: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'],
}
const MIME_EXT = {
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/x-flv': 'flv', 'video/x-matroska': 'mkv',
  'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/webm': 'weba',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
}

// ---------- 听请求 ----------

let found = null // { [tabId]: item[] }；后台随时会被浏览器收走，所以同时存进 session
let loading = null
let saveTimer = null

function load() {
  loading ??= chrome.storage.session.get('catcher_found').then((s) => {
    found = s.catcher_found || {}
  })
  return loading
}
function save() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => chrome.storage.session.set({ catcher_found: found }).catch(() => {}), 300)
}

const headerOf = (details, name) => details.responseHeaders?.find((h) => h.name.toLowerCase() === name)?.value || ''
const extOf = (pathname) => (pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1] || '').toLowerCase()

/** 一条响应是不是值得收的媒体；不是就返回 null。 */
export function classify(details) {
  let url
  try {
    url = new URL(details.url)
  } catch {
    return null
  }
  if (!/^https?:$/.test(url.protocol) || ['127.0.0.1', 'localhost'].includes(url.hostname)) return null
  if (details.statusCode && details.statusCode >= 400) return null

  const mime = headerOf(details, 'content-type').split(';')[0].trim().toLowerCase()
  const ext = extOf(url.pathname)
  const isHls = /mpegurl/.test(mime) || ext === 'm3u8'
  const generic = !mime || /octet-stream|binary/.test(mime)
  // .ts 是 m3u8 的分片，收 m3u8 就够了
  if (!isHls && (ext === 'ts' || mime === 'video/mp2t')) return null
  const kind = isHls
    ? 'hls'
    : mime.startsWith('video/') || ((generic || details.type === 'media') && EXTS.video.includes(ext))
      ? 'video'
      : mime.startsWith('audio/') || (generic && EXTS.audio.includes(ext))
        ? 'audio'
        : null
  if (!kind) return null

  // Instagram / Facebook 把一个文件切成很多段来请求，去掉范围参数就是整个文件
  if (/(cdninstagram\.com|fbcdn\.net)$/.test(url.hostname)) {
    url.searchParams.delete('bytestart')
    url.searchParams.delete('byteend')
  }

  const total = Number(headerOf(details, 'content-range').split('/')[1]) || (details.statusCode === 206 ? 0 : Number(headerOf(details, 'content-length')) || 0)
  if (kind !== 'hls' && total && total < MIN_BYTES) return null

  const item = { url: url.href, kind, ext: isHls ? 'm3u8' : MIME_EXT[mime] || ext || 'mp4', size: total, time: Date.now() }
  if (ext === 'm4s') item.ext = 'm4s'

  // B 站的音画是两条，文件名像 123456-1-30080.m4s；302xx 是声音
  const bili = url.pathname.match(/\/(\d+)[-_][^/]*-(\d{5,6})\.m4s$/)
  if (bili) {
    item.group = bili[1]
    item.kind = /^302\d\d$/.test(bili[2]) ? 'audio' : 'video'
  } else if (/media-audio/.test(url.pathname)) {
    item.kind = 'audio'
  }
  // 小红书等平台音画分离流共享长十六进制前缀（如 01eb30e9f41ef15601037001a2b7...）
  if (!item.group) {
    const fileStem = (url.pathname.split('/').pop() || '').match(/^([0-9a-f]{20,})/i)
    if (fileStem) item.group = `hex:${fileStem[1].slice(0, 24)}`
  }
  return item
}

async function onResponse(details) {
  await load()
  if (details.type === 'main_frame') {
    if (found[details.tabId]) {
      delete found[details.tabId]
      save()
    }
    return
  }
  if (details.tabId < 0) return
  const item = classify(details)
  if (!item) return
  const list = (found[details.tabId] ??= [])
  const key = item.url.split('?')[0]
  const same = list.findIndex((x) => (item.kind === 'hls' ? x.url === item.url : x.url.split('?')[0] === key))
  // 同一个文件又被请求：换成新地址（旧的可能过期），排到最后
  if (same >= 0) {
    const [old] = list.splice(same, 1)
    item.size ||= old.size
  }
  list.push(item)
  if (list.length > MAX_PER_TAB) list.shift()
  save()
}

const FILTER = { urls: ['<all_urls>'], types: ['main_frame', 'media', 'xmlhttprequest', 'other', 'object'] }
function listen() {
  if (chrome.webRequest.onResponseStarted.hasListener(onResponse)) chrome.webRequest.onResponseStarted.removeListener(onResponse)
  chrome.webRequest.onResponseStarted.addListener(onResponse, FILTER, ['responseHeaders'])
}
listen()
chrome.permissions.onAdded.addListener(listen)
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await load()
  if (found[tabId]) {
    delete found[tabId]
    save()
  }
})

// ---------- 读网页：标题、作者、封面、大图、正在看的视频 ----------

// 注入到网页里执行，不能引用外面的变量
export function readPage() {
  const metaOf = (...names) => {
    for (const n of names) {
      const v = document.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.content?.trim()
      if (v) return v
    }
    return ''
  }
  const http = (u) => {
    try {
      const x = new URL(u, location.href)
      return /^https?:$/.test(x.protocol) ? x.href : ''
    } catch {
      return ''
    }
  }
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0)
    const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)
    return w > 0 && h > 0 ? w * h : 0
  }
  const video =
    document.querySelector('#noteContainer video, .note-container video') ||
    [...document.querySelectorAll('video')].sort((a, b) => shown(b) - shown(a))[0]
  const noteCoverImg = document.querySelector('#noteContainer img.cover, .note-container .media-container img, #noteContainer xg-poster')
  const notePosterBg = noteCoverImg?.style?.backgroundImage?.match(/url\(["']?([^"')]+)["']?\)/)?.[1] || ''
  const images = [...document.images]
    .filter((i) => i.naturalWidth >= 400 && i.naturalHeight >= 300 && shown(i) > 0)
    .sort((a, b) => shown(b) - shown(a))
    .map((i) => ({ url: http(i.currentSrc || i.src), width: i.naturalWidth, height: i.naturalHeight }))
    .filter((i, n, all) => i.url && all.findIndex((x) => x.url === i.url) === n)
    .slice(0, 12)
  return {
    title: document.title || metaOf('og:title'),
    url: location.href,
    source: metaOf('og:site_name', 'application-name') || location.hostname.replace(/^www\./, ''),
    author: metaOf('author', 'article:author', 'og:video:director'),
    description: metaOf('og:description', 'description').slice(0, 1000),
    poster: http(video?.poster || notePosterBg || noteCoverImg?.currentSrc || noteCoverImg?.src || '') || http(metaOf('og:image', 'twitter:image')),
    playing: video ? http(video.currentSrc || video.src) : '',
    hasVideo: Boolean(video),
    images,
  }
}

const SITE_NAMES = [
  [/(^|\.)xiaohongshu\.com$/, '小红书'], [/(^|\.)douyin\.com$/, '抖音'], [/(^|\.)bilibili\.com$/, 'B站'],
  [/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)(x|twitter)\.com$/, 'X'], [/(^|\.)youtube\.com$/, 'YouTube'],
  [/(^|\.)weixin\.qq\.com$/, '微信公众号'], [/(^|\.)pinterest\.[a-z.]+$/, 'Pinterest'],
]

export function cleanPage(page) {
  const host = new URL(page.url).hostname
  const name = SITE_NAMES.find(([re]) => re.test(host))?.[1]
  return {
    ...page,
    source: name || page.source,
    // 去掉「(3) 」未读数和「 - 小红书」这类网站名后缀
    title: page.title.replace(/^\(\d+\+?\)\s*/, '').replace(/\s*[-_|·/]\s*(小红书|抖音|哔哩哔哩.*|bilibili.*|YouTube|Instagram|X|Pinterest)\s*$/i, '').trim(),
  }
}

// ---------- 整理成侧边栏里的清单 ----------

/** 把抓到的条目整理成可选项：B 站音画配成一对，m3u8 去掉属于同一个视频的子清单。 */
export async function buildChoices(items, page, fetchText) {
  const recent = [...items].reverse()
  const choices = []
  const used = new Set()

  const hls = recent.filter((i) => i.kind === 'hls').slice(0, 8)
  const parsed = await Promise.all(
    hls.map(async (i) => {
      try {
        return { item: i, list: parseM3u8(await fetchText(i.url), i.url) }
      } catch {
        return { item: i, list: null }
      }
    }),
  )
  const bare = (u) => u.split('?')[0]
  const children = new Set(parsed.flatMap((p) => (p.list?.master ? [...p.list.variants, ...p.list.audios].map((v) => bare(v.url)) : [])))
  for (const { item, list } of parsed) {
    if (!list || children.has(bare(item.url))) continue
    const top = list.master ? list.variants[0] : null
    choices.push({ id: item.url, kind: 'video', parts: [{ type: 'hls', url: item.url }], label: `视频${top?.height ? `（${top.height}p）` : ''}`, time: item.time })
  }
  // 有 m3u8 时，.m4s 是它的分片
  if (choices.length) recent.filter((i) => i.ext === 'm4s' && !i.group).forEach((i) => used.add(i.url))

  for (const item of recent) {
    if (item.kind === 'hls' || used.has(item.url)) continue
    used.add(item.url)
    const parts = [{ type: 'file', url: item.url, ext: item.ext }]
    let kind = item.kind
    let label = kind === 'audio' ? '声音' : '视频'
    let size = item.size
    if (item.group) {
      const mates = recent.filter((x) => x.group === item.group)
      mates.forEach((x) => used.add(x.url))
      const video = mates.find((x) => x.kind === 'video')
      const audio = mates.find((x) => x.kind === 'audio')
      if (video && audio) {
        parts.splice(0, 1, { type: 'file', url: video.url, ext: video.ext || 'm4s' }, { type: 'file', url: audio.url, ext: audio.ext || 'm4a' })
        kind = 'video'
        label = '视频 + 声音'
        size = (video.size || 0) + (audio.size || 0)
      }
    }
    const name = decodeURIComponent(new URL(item.url).pathname.split('/').pop() || '')
    choices.push({ id: item.url, kind, parts, label, size, name, time: item.time, playing: Boolean(page.playing) && bare(page.playing) === bare(item.url) })
  }
  // 仅当未嗅探到任何真实视频流、且 <video src> 本身是可下载的视频直链时才兜底展示
  if (!choices.length && page.playing) {
    const ext = extOf(new URL(page.playing).pathname)
    if (EXTS.video.includes(ext)) choices.push({ id: page.playing, kind: 'video', parts: [{ type: 'file', url: page.playing, ext }], label: '视频', time: Date.now(), playing: true })
  }
  choices.sort((a, b) => Number(b.playing || 0) - Number(a.playing || 0) || b.time - a.time)
  const media = choices.slice(0, 20)
  // 同一页面抓到多条同名视频（如多个「视频（1080p）」）时编上序号，避免看起来完全一样
  const labelCounts = new Map()
  for (const c of media) labelCounts.set(c.label, (labelCounts.get(c.label) || 0) + 1)
  const labelSeen = new Map()
  for (const c of media) {
    if ((labelCounts.get(c.label) || 0) > 1) {
      const idx = (labelSeen.get(c.label) || 0) + 1
      labelSeen.set(c.label, idx)
      c.label = c.label.replace(/^([^（(]+)/, `$1 ${idx}`)
    }
  }
  // 不替用户自动勾选文件，由用户明确勾选要下载的内容
  const images = page.images.map((i) => ({ id: i.url, kind: 'image', parts: [{ type: 'file', url: i.url }], label: i.width ? `${i.width}×${i.height}` : '图片', thumb: i.url }))
  return { media, images }
}

// ---------- 下载 ----------

// 很多图床和视频站会检查「从哪个网页来的」。规则只作用于本插件自己发出的请求，用完就撤。
async function setReferer(pageUrl) {
  const origin = new URL(pageUrl).origin
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [RULE_ID],
    addRules: [
      {
        id: RULE_ID,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [
            { header: 'referer', operation: 'set', value: `${origin}/` },
            { header: 'origin', operation: 'set', value: origin },
          ],
        },
        condition: {
          initiatorDomains: [chrome.runtime.id],
          excludedRequestDomains: ['127.0.0.1', 'localhost'],
          resourceTypes: ['xmlhttprequest'],
        },
      },
    ],
  })
}
const clearReferer = () => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [RULE_ID] }).catch(() => {})

let job = null // { status, message, loaded, total, title, tabId, result }
let abort = null

function report(patch) {
  job = { ...job, ...patch }
  chrome.storage.session.set({ catcher_job: job }).catch(() => {})
  chrome.runtime.sendMessage({ type: 'CATCHER_JOB', job }).catch(() => {})
}

async function get(url, { signal, range } = {}) {
  const res = await fetch(url, { signal, credentials: 'include', headers: range ? { Range: `bytes=${range[0]}-${range[1]}` } : {} })
  if (!res.ok) throw new Error(res.status === 403 ? '网站拒绝了下载（403），刷新网页再试一次' : `下载失败（HTTP ${res.status}）`)
  return res
}
async function getBytes(url, range, signal) {
  const res = await get(url, { signal, range })
  const bytes = new Uint8Array(await res.arrayBuffer())
  // 有的服务器不理会范围请求，直接给整个文件
  return range && res.status === 200 ? bytes.slice(range[0], range[1] + 1) : bytes
}

async function studio(action, { params = {}, body, signal } = {}) {
  let res
  try {
    res = await fetch(`${STUDIO}/api/collect/${action}?${new URLSearchParams(params)}`, { method: 'POST', body, signal })
  } catch (err) {
    if (signal?.aborted) throw err
    throw new Error('连不上 Ooomni，先把它打开（127.0.0.1:24900）')
  }
  const isJson = (res.headers.get('content-type') || '').includes('json')
  const data = isJson ? await res.json() : null
  // 旧版 Studio 不认识这个接口，会返回网页
  if (!data) throw new Error('Ooomni 版本太旧，重启一次再试')
  if (!res.ok) throw new Error(data.error || `Studio 出错（${res.status}）`)
  return data
}

/** 攒够一块就传给 Studio，内存里最多留几 MB。 */
function uploader(id, name, signal) {
  let parts = []
  let held = 0
  let offset = 0
  const flush = async () => {
    if (!held) return
    const body = new Blob(parts)
    parts = []
    held = 0
    await studio('chunk', { params: { id, name, offset }, body, signal })
    offset += body.size
  }
  return {
    async write(bytes) {
      for (let i = 0; i < bytes.byteLength; i += CHUNK) {
        const piece = bytes.subarray(i, i + CHUNK)
        parts.push(piece)
        held += piece.byteLength
        if (held >= CHUNK) await flush()
      }
      report({ loaded: (job.loaded || 0) + bytes.byteLength })
    },
    async end() {
      await flush()
      if (!offset) throw new Error('下载到的是空文件')
    },
  }
}

async function saveFile(id, base, part, signal) {
  const res = await get(part.url, { signal })
  const mime = (res.headers.get('content-type') || '').split(';')[0].toLowerCase()
  if (/^text\/|json/.test(mime)) throw new Error('网站返回的不是媒体文件，刷新网页再试一次')
  const ext = part.ext || MIME_EXT[mime] || extOf(new URL(part.url).pathname) || 'jpg'
  report({ total: (job.total || 0) + (Number(res.headers.get('content-length')) || 0) })
  const name = `${base}.${ext}`
  const up = uploader(id, name, signal)
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    await up.write(value)
  }
  await up.end()
  return [name]
}

async function saveHls(id, base, part, signal) {
  const read = async (url) => parseM3u8(await (await get(url, { signal })).text(), url)
  let list = await read(part.url)
  const names = []
  const one = async (media, suffix) => {
    checkPlayable(media)
    const name = `${base}${suffix}.${media.fmp4 ? 'mp4' : 'ts'}`
    const up = uploader(id, name, signal)
    let n = 0
    for await (const bytes of readSegments(media, (u, r) => getBytes(u, r, signal))) {
      await up.write(bytes)
      n += 1
      report({ message: `正在下载分片 ${Math.min(n, media.segments.length)}/${media.segments.length}` })
    }
    await up.end()
    names.push(name)
  }
  if (list.master) {
    const { variants, audios } = list
    const best = variants[0]
    const group = audios.filter((a) => a.group === best.audio)
    const audio = group.find((a) => a.isDefault) || group[0]
    list = await read(best.url)
    await one(list, '')
    if (audio) await one(await read(audio.url), '-audio')
  } else await one(list, '')
  return names
}

async function collect({ page, choices, title, notes, projects = [] }) {
  abort = new AbortController()
  const { signal } = abort
  // 下载期间让后台保持运行
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000)
  let id = null
  try {
    report({ status: 'running', message: '正在连接 Ooomni…', loaded: 0, total: 0, title, result: null })
    id = (await studio('start', { signal })).id
    await setReferer(page.url)
    const files = []
    let n = 0
    for (const choice of choices) {
      for (const part of choice.parts) {
        n += 1
        report({ message: `正在下载 ${choice.label || ''}`.trim() })
        files.push(...(await (part.type === 'hls' ? saveHls : saveFile)(id, `part${n}`, part, signal)))
      }
    }
    let poster = null
    if (page.poster && !choices.some((c) => c.kind === 'image')) {
      // 封面拿不到不影响收藏，Studio 会从视频里截一帧
      poster = await saveFile(id, 'web-poster', { url: page.poster }, signal).then((r) => r[0]).catch(() => null)
      signal.throwIfAborted()
    }
    // 只存链接时，封面就是主图
    if (!files.length && poster) {
      files.push(poster)
      poster = null
    }
    report({ message: '正在合并并写入参考库…' })
    const body = JSON.stringify({ title, url: page.url, source: page.source, author: page.author, platform: page.platform, text: page.text, date: page.date, stats: page.stats, notes, projects, files, poster })
    const result = await studio('finish', { params: { id }, body, signal })
    id = null
    if (page.stats && !result.post) result.warnings = [...(result.warnings || []), '作者、正文和数字没存下来：Ooomni 还是旧版，重启一次再抓。']
    report({ status: 'done', message: `抓好了：${result.title}`, result })
  } catch (err) {
    if (id) await studio('cancel', { params: { id } }).catch(() => {})
    report(signal.aborted ? { status: 'cancelled', message: '已取消' } : { status: 'error', message: String(err?.message || err) })
  } finally {
    clearInterval(alive)
    abort = null
    await clearReferer()
  }
}

// ---------- 侧边栏的消息 ----------

const handlers = {
  async CATCHER_LIST({ tabId }) {
    await load()
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: readPage })
    const page = cleanPage(result)
    const platform = platformOf(page.url)
    if (platform) {
      const [read] = await chrome.scripting.executeScript({ target: { tabId }, func: readPost, args: [platform] })
      const post = read?.result
      if (post?.stats) {
        page.platform = platform
        page.title = post.title || page.title
        page.author = post.author || page.author
        page.text = post.text
        page.date = post.date
        page.stats = post.stats
        page.list = post.list // 一页很多条的，不替人勾
        // 已识别到具体帖子时，只保留这条帖子自己的图，绝不把背景推荐流里的图混进来
        page.images = post.images.map((url) => page.images.find((i) => i.url === url) || { url })
      } else {
        // 已知自媒体平台的首页/推荐流/列表页（尚未点开具体帖子），不把信息流里自动预加载的视频塞给用户
        page.platform = platform
        page.notPost = true
        const saved = await fetch(`${STUDIO}/api/references`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => null)
        return { ok: true, page, media: [], images: [], studio: Boolean(saved), already: null }
      }
    }
    const items = found[tabId] || []
    const needsReferer = !abort && items.some((i) => i.kind === 'hls')
    if (needsReferer) await setReferer(page.url)
    const fetchText = async (url) => (await get(url, { signal: AbortSignal.timeout(6000) })).text()
    const choices = await buildChoices(items, page, fetchText)
    if (needsReferer && !abort) await clearReferer()
    const saved = await fetch(`${STUDIO}/api/references`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => null)
    const already = saved?.marketReferences?.find((r) => r.pageUrl && pageKey(r.pageUrl) === pageKey(page.url))?.title || null
    return { ok: true, page, ...choices, studio: Boolean(saved), already }
  },
  async CATCHER_SAVE(message) {
    if (abort) return { ok: false, error: '上一条还在下载' }
    collect(message.payload)
    return { ok: true }
  },
  async CATCHER_CANCEL() {
    abort?.abort()
    return { ok: true }
  },
  async CATCHER_JOB_STATUS() {
    if (!job) {
      job = (await chrome.storage.session.get('catcher_job')).catcher_job || null
      if (job?.status === 'running') job = { ...job, status: 'error', message: '下载被浏览器中断了，再收一次' }
    }
    return { ok: true, job }
  },
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = handlers[message?.type]
  // 只听自己的侧边栏，不听网页里的脚本
  if (!handler || sender.tab) return false
  handler(message)
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }))
  return true
})
