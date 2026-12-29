import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAccess } from './access.mjs'
import { createAccounts } from './account.mjs'
import { createAnalytics, PLATFORM_KEYS } from './analytics.mjs'
import { handleResearch, listReports } from './research.mjs'
import { handleCollect } from './collect.mjs'
import { createLive } from './live.mjs'
import { createSyncJobs } from './syncjobs.mjs'
import { EXTENSION_DIR, handleExtension } from './extension.mjs'
import { DIST_DIR, serveIndex } from './page.mjs'
import { scanSkills, setSkillOwner } from './skills.mjs'
import { CATEGORIES, createLedger } from '../src/finance/ledger.mjs' // 和 ooomni finance 用同一套规则
import { createForecasts } from '../src/forecast/forecast.mjs' // 和 ooomni forecast 用同一套规则
import { CMD, home, short, skillRoots as findSkillRoots } from '../src/workspace.mjs'
import { installStarter } from '../src/starter.mjs' // 和 ooomni starter 是同一套做法
import { createPosts } from './newpost.mjs'
import { createPostMatcher } from './match.mjs'
import { countWorkFiles, createWorkFiles } from './workfiles.mjs'
import { createCover } from './cover.mjs'
import { createPostAssets } from './postassets.mjs'
import { createVoice } from './voice.mjs'
import { checkOwner, ownerOf, ownerRecord } from './owner.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OMNI_ROOT = home()
const OMNI_MEDIA_ROOT = path.join(OMNI_ROOT, 'media')
const OMNI_AUDIO_ROOT = path.join(OMNI_ROOT, 'audio')
const OMNI_REFS_ROOT = path.join(OMNI_ROOT, 'references', 'market')
const PORT = Number(process.env.PORT || 24900)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

function safeReadJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'))
  } catch {
    return null
  }
}

function safeReadText(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf8')
  } catch {
    return null
  }
}

function listFilesInSubdir(postDir, subdir) {
  const dir = path.join(postDir, subdir)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && !d.name.startsWith('.'))
    .map((d) => {
      const full = path.join(dir, d.name)
      const stat = fs.statSync(full)
      const ext = path.extname(d.name).toLowerCase()
      return {
        name: d.name,
        subdir,
        ext,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        kind: ['.mp4', '.mov'].includes(ext)
          ? 'video'
          : ['.png', '.jpg', '.jpeg', '.webp'].includes(ext)
            ? 'image'
            : ['.md', '.txt'].includes(ext)
              ? 'text'
              : 'other',
      }
    })
}

function normalizeHashtag(tag) {
  return String(tag || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '')
}

function splitBodyAndHashtags(bodyText) {
  const normalized = String(bodyText || '').replace(/\r\n/g, '\n').trim()
  if (!normalized) return { body: '', hashtags: [] }
  const lines = normalized.split('\n')
  const lastLine = lines[lines.length - 1].trim()
  // Check if the last line is purely hashtags like "#tag1 #tag2 #tag3"
  if (lastLine && /^(#[^\s#]+)(\s+#[^\s#]+)*$/.test(lastLine)) {
    const hashtags = [...new Set(lastLine.split(/\s+/).map(normalizeHashtag).filter(Boolean))]
    let end = lines.length - 1
    while (end > 0 && !lines[end - 1].trim()) end -= 1
    return {
      body: lines.slice(0, end).join('\n').trim(),
      hashtags,
    }
  }
  return { body: normalized, hashtags: [] }
}

function formatCopyTxt(cfg) {
  const parts = []
  const title = String(cfg?.title || '').trim()
  const body = String(cfg?.body || '').trim()
  const hashtags = Array.isArray(cfg?.hashtags)
    ? [...new Set(cfg.hashtags.map(normalizeHashtag).filter(Boolean))]
    : []
  if (title) parts.push(title)
  if (body) parts.push(body)
  if (hashtags.length > 0) parts.push(hashtags.map((t) => `#${t}`).join(' '))
  return parts.join('\n\n') + (parts.length > 0 ? '\n' : '')
}

function parseXhsCopy(copyText, fallbackTitle = '') {
  if (!copyText || !copyText.trim()) {
    return { title: fallbackTitle, body: '', hashtags: [], raw: '' }
  }
  const normalized = copyText.replace(/\r\n/g, '\n').trim()
  const lines = normalized.split('\n')
  const title = (lines[0] || fallbackTitle).trim()
  let restStart = 1
  while (restStart < lines.length && !lines[restStart].trim()) restStart += 1
  const fullBody = lines.slice(restStart).join('\n').trim()
  const { body, hashtags } = splitBodyAndHashtags(fullBody)
  return { title, body, hashtags, raw: normalized }
}

function normalizePlatformPublishConfig(platform, rawCfg, fallbackCopy) {
  const src = rawCfg && typeof rawCfg === 'object' ? rawCfg : {}
  const hashtags = Array.isArray(src.hashtags)
    ? [...new Set(src.hashtags.map(normalizeHashtag).filter(Boolean))]
    : fallbackCopy?.hashtags || []

  const base = {
    mode: src.mode === 'image' ? 'image' : 'video',
    title: typeof src.title === 'string' ? src.title : fallbackCopy?.title || '',
    body: typeof src.body === 'string' ? src.body : fallbackCopy?.body || '',
    hashtags,
    videoUrl: typeof src.videoUrl === 'string' ? src.videoUrl.trim() : '',
    coverUrl: typeof src.coverUrl === 'string' ? src.coverUrl.trim() : '',
    scheduleEnabled: Boolean(src.scheduleEnabled && src.scheduleTime),
    scheduleTime: typeof src.scheduleTime === 'string' ? src.scheduleTime.trim() : '',
    visibility: ['public', 'friends', 'private'].includes(src.visibility) ? src.visibility : 'public',
  }

  if (platform === 'xhs') {
    return {
      ...base,
      originalClaim: Boolean(src.originalClaim),
      allowCopy: src.allowCopy !== false,
      aiGenerated: Boolean(src.aiGenerated),
      collection: typeof src.collection === 'string' ? src.collection.trim() : '',
      collectionDesc: typeof src.collectionDesc === 'string' ? src.collectionDesc.trim() : '',
      autoCreateCollection: src.autoCreateCollection !== false,
    }
  }
  if (platform === 'wechat') {
    return {
      ...base,
      mode: src.mode === 'video' ? 'video' : 'image',
      bodyHtml: typeof src.bodyHtml === 'string' ? src.bodyHtml : fallbackCopy?.bodyHtml || '',
      digest: typeof src.digest === 'string' ? src.digest.trim() : '',
      author: typeof src.author === 'string' ? src.author.trim() : '',
    }
  }
  if (platform === 'douyin') {
    return {
      ...base,
      coverUrlLandscape: typeof src.coverUrlLandscape === 'string' ? src.coverUrlLandscape.trim() : '',
      allowSave: src.allowSave !== false,
      collection: typeof src.collection === 'string' ? src.collection.trim() : '',
      collectionDesc: typeof src.collectionDesc === 'string' ? src.collectionDesc.trim() : '',
      autoCreateCollection: src.autoCreateCollection !== false,
    }
  }
  if (platform === 'bilibili') {
    return {
      ...base,
      coverUrlLandscape: typeof src.coverUrlLandscape === 'string' ? src.coverUrlLandscape.trim() : '',
    }
  }
  return {
    ...base,
    mode: platform === 'x' ? (src.mode === 'video' ? 'video' : 'image') : base.mode,
  }
}

// 影片从「成片」挪进平台文件夹后，旧地址自动指到新位置（只在旧文件确实不在、平台文件夹里有同名文件时）
function relocateMovedAssets(postDir, config) {
  for (const platform of ['xhs', 'douyin', 'wechat', 'bilibili', 'instagram', 'youtube', 'x']) {
    for (const field of ['videoUrl', 'coverUrl', 'coverUrlLandscape']) {
      const url = config[platform]?.[field]
      if (!url) continue
      const m = url.match(/^(\/media\/[^/]+\/posts\/[^/]+)\/([^/]+)\/([^/]+)$/)
      if (!m) continue
      let folder, name
      try {
        folder = decodeURIComponent(m[2])
        name = decodeURIComponent(m[3])
      } catch {
        continue
      }
      if (folder === platform || fs.existsSync(path.join(postDir, folder, name))) continue
      if (fs.existsSync(path.join(postDir, platform, name))) config[platform][field] = `${m[1]}/${platform}/${m[3]}`
    }
  }
  return config
}

function loadPostPublishConfig(postDir, xhsCopy, douyinCopy) {
  const publishJsonPath = path.join(postDir, 'publish.json')
  const saved = safeReadJson(publishJsonPath)
  const wechatHtmlPath = path.join(postDir, 'wechat', 'article.html')
  const wechatHtmlFallback = fs.existsSync(wechatHtmlPath) ? fs.readFileSync(wechatHtmlPath, 'utf8') : ''
  const readPlatformCopy = (plat) => {
    const p = path.join(postDir, plat, 'copy.txt')
    const raw = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''
    return parseXhsCopy(raw, '')
  }
  const wechatCopy = { ...readPlatformCopy('wechat'), bodyHtml: wechatHtmlFallback }
  return relocateMovedAssets(postDir, {
    version: 1,
    persisted: Boolean(saved),
    status: saved?.status,
    publishedAt: saved?.publishedAt,
    xhs: normalizePlatformPublishConfig('xhs', saved?.xhs, xhsCopy),
    douyin: normalizePlatformPublishConfig('douyin', saved?.douyin, douyinCopy),
    wechat: normalizePlatformPublishConfig('wechat', saved?.wechat, wechatCopy),
    bilibili: normalizePlatformPublishConfig('bilibili', saved?.bilibili, readPlatformCopy('bilibili')),
    instagram: normalizePlatformPublishConfig('instagram', saved?.instagram, readPlatformCopy('instagram')),
    youtube: normalizePlatformPublishConfig('youtube', saved?.youtube, readPlatformCopy('youtube')),
    x: normalizePlatformPublishConfig('x', saved?.x, readPlatformCopy('x')),
  })
}

function savePostPublishConfig(postDir, incoming) {
  const publishJsonPath = path.join(postDir, 'publish.json')
  const existing = safeReadJson(publishJsonPath) || {}
  const next = {
    ...existing, // keep status / publishedAt / publishedPlatforms
    version: 1,
    updatedAt: new Date().toISOString(),
    xhs: normalizePlatformPublishConfig('xhs', incoming?.xhs ?? existing.xhs, null),
    douyin: normalizePlatformPublishConfig('douyin', incoming?.douyin ?? existing.douyin, null),
    wechat: normalizePlatformPublishConfig('wechat', incoming?.wechat ?? existing.wechat, null),
    bilibili: normalizePlatformPublishConfig('bilibili', incoming?.bilibili ?? existing.bilibili, null),
    instagram: normalizePlatformPublishConfig('instagram', incoming?.instagram ?? existing.instagram, null),
    youtube: normalizePlatformPublishConfig('youtube', incoming?.youtube ?? existing.youtube, null),
    x: normalizePlatformPublishConfig('x', incoming?.x ?? existing.x, null),
  }
  relocateMovedAssets(postDir, next)
  const tmp = publishJsonPath + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8')
  fs.renameSync(tmp, publishJsonPath)

  // Keep per-platform copy.txt in sync when populated
  for (const platform of ['xhs', 'douyin', 'wechat', 'bilibili', 'instagram', 'youtube', 'x']) {
    const platDir = path.join(postDir, platform)
    const platCfg = next[platform]
    const formatted = formatCopyTxt(platCfg)
    if (formatted && (fs.existsSync(platDir) || platCfg.title || platCfg.body)) {
      fs.mkdirSync(platDir, { recursive: true })
      fs.writeFileSync(path.join(platDir, 'copy.txt'), formatted, 'utf8')
    }
    if (platform === 'wechat' && platCfg?.bodyHtml) {
      fs.mkdirSync(platDir, { recursive: true })
      fs.writeFileSync(path.join(platDir, 'article.html'), platCfg.bodyHtml, 'utf8')
    }
  }

  return { ...next, persisted: true }
}

// Release plan of a project: media/<project>/schedule.json. An item without a date is still in the idea pool.
const SCHEDULE_STATUSES = ['idea', 'making', 'ready', 'published']
const SCHEDULE_PLATFORMS = ['xhs', 'douyin', 'wechat', 'bilibili', 'instagram', 'youtube', 'x']
const ledger = createLedger(OMNI_MEDIA_ROOT)
const listWorkFiles = createWorkFiles({ mediaRoot: OMNI_MEDIA_ROOT })
const scheduleFile = (projectId) => path.join(OMNI_MEDIA_ROOT, projectId, 'schedule.json')

function readSchedule(projectId) {
  const saved = safeReadJson(scheduleFile(projectId))
  return Array.isArray(saved?.items) ? saved.items : []
}

function updateSchedule(projectId, { item: change, remove, replace, patch }) {
  const file = scheduleFile(projectId)
  if (fs.existsSync(file) && !Array.isArray(safeReadJson(file)?.items)) {
    throw new Error('schedule.json 格式有误，先修好再保存')
  }
  let items = readSchedule(projectId)
  // patch 是要改的那条的 id：没提到的照旧，免得盖掉别处刚改的
  const old = patch && items.find((i) => i.id === patch)
  if (patch && !old) throw new Error('这一条已经不在了')
  const item = old ? { ...old, ...change, id: patch } : change
  if (remove) {
    items = items.filter((i) => i.id !== remove)
  } else {
    const title = String(item?.title || '').trim()
    const date = String(item?.date || '')
    const time = String(item?.time || '')
    if (!title) throw new Error('标题不能为空')
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('日期格式不对')
    if (!/^\d{2}:\d{2}$/.test(time)) throw new Error('时间格式不对')
    const platforms = SCHEDULE_PLATFORMS.filter((p) => Array.isArray(item.platforms) && item.platforms.includes(p))
    const next = {
      id: String(item.id || '') || `idea-${Date.now().toString(36)}`,
      date,
      time,
      title,
      kind: String(item.kind || '').trim(),
      status: SCHEDULE_STATUSES.includes(item.status) ? item.status : 'idea',
      note: String(item.note || '').trim(),
      ...(platforms.length && { platforms }),
    }
    const at = items.findIndex((i) => i.id === (replace || next.id))
    if (at >= 0) items[at] = next
    else items.push(next)
  }
  const tmp = file + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, items }, null, 2) + '\n', 'utf8')
  fs.renameSync(tmp, file)
  return items
}

function extractDraftMeta(draftText, fallbackId) {
  if (!draftText) return { title: fallbackId, summary: '', goals: [] }
  const titleMatch = draftText.match(/^#\s+(.+)$/m)
  const title = titleMatch
    ? titleMatch[1].replace(/^[A-Z]\d+\s*[｜|]\s*/, '').trim() || fallbackId
    : fallbackId
  const pillarMatch = draftText.match(/^>\s*内容支柱[：:]\s*(.+)$/m)
  const summary = pillarMatch ? pillarMatch[1].trim() : ''
  const goals = []
  for (const line of draftText.split('\n')) {
    const m = line.match(/^(?:\d+\.\s+|-\s+)\*\*(.+?)\*\*/)
    if (m && goals.length < 4) goals.push(m[1].trim())
  }
  return { title, summary, goals }
}

// Tags come from the asset catalog (catalog.json, written by `ooomni assets`), never from file names.
const CATALOG = path.join(OMNI_ROOT, 'catalog.json')
let starting = null // 正在装上手包：点两次也只装一次

function readCatalog() {
  const cat = safeReadJson(CATALOG)
  return cat && cat.assets ? cat : { version: 1, assets: {} }
}

function writeCatalog(cat) {
  cat.assets = Object.fromEntries(Object.entries(cat.assets).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  const tmp = CATALOG + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(cat, null, 1))
  fs.renameSync(tmp, CATALOG)
}

// 可复用素材 = 素材文件夹里的文件 + catalog 里登记过的文件（可以在别处）
const SHARED_DIRS = ['audio/sfx', 'audio/bgm', 'images', 'videos']
const mediaAccounts = () => {
  try {
    return fs.readdirSync(OMNI_MEDIA_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name)
  } catch {
    return []
  }
}
// 公共的四个文件夹，加上每个账号自己的 media/<账号>/assets
const libraryDirs = () => [...SHARED_DIRS, ...mediaAccounts().map((id) => `media/${id}/assets`)]
const skillRoots = () => findSkillRoots(OMNI_ROOT)
const LIBRARY_EXTS = {
  audio: ['.mp3', '.wav', '.m4a', '.ogg'],
  image: ['.png', '.jpg', '.jpeg', '.webp'],
  video: ['.mp4', '.mov'],
}

function assetCategory(key, record) {
  const ext = path.extname(key).toLowerCase()
  if (LIBRARY_EXTS.image.includes(ext)) return 'image'
  if (LIBRARY_EXTS.video.includes(ext)) return 'video'
  if (!LIBRARY_EXTS.audio.includes(ext)) return null
  return key.startsWith('audio/bgm/') || record?.kind === 'bgm' ? 'bgm' : 'sfx'
}

function scanAssets() {
  const catalog = readCatalog().assets
  const keys = new Set(Object.keys(catalog))
  for (const dir of libraryDirs()) {
    const full = path.join(OMNI_ROOT, dir)
    if (!fs.existsSync(full)) continue
    for (const rel of fs.readdirSync(full, { recursive: true })) {
      if (!rel.split(path.sep).some((part) => part.startsWith('.'))) keys.add(`${dir}/${rel.split(path.sep).join('/')}`)
    }
  }
  const results = []
  for (const key of keys) {
    const r = catalog[key] || {}
    const category = assetCategory(key, r)
    const stat = category && fs.statSync(path.join(OMNI_ROOT, key), { throwIfNoEntry: false })
    if (!stat || !stat.isFile()) continue
    results.push({
      name: path.posix.basename(key),
      key,
      category,
      catalogued: Boolean(catalog[key]),
      account: ownerOf(r.account, key),
      title: r.title || '',
      tags: r.tags || [],
      use: r.use || [],
      mood: r.mood || [],
      note: r.note || '',
      license: r.license || '',
      usedIn: r.used_in || [],
      duration: r.measured?.duration ?? null,
      width: r.measured?.width ?? null,
      height: r.measured?.height ?? null,
      sourceUrl: r.source?.url || '',
      sourceTags: r.source?.source_tags || [],
      size: stat.size,
      url: `/library/${key.split('/').map(encodeURIComponent).join('/')}`,
    })
  }
  return results
}

function inferMediaKind(ext) {
  if (['.mp4', '.mov', '.webm'].includes(ext)) return 'video'
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) return 'image'
  if (['.mp3', '.wav', '.m4a', '.ogg'].includes(ext)) return 'audio'
  if (['.md', '.txt'].includes(ext)) return 'text'
  return 'other'
}

// 参考来自哪个平台；早先手动收的没记，从来源里认
const REFERENCE_SOURCES = [
  ['xhs', /^小红书/], ['douyin', /^抖音/], ['wechat', /^(微信)?公众号/], ['bilibili', /^(B站|哔哩哔哩)/i],
  ['instagram', /^Instagram/i], ['youtube', /^YouTube/i], ['x', /^(X|Twitter)(\s|$)/i], ['pinterest', /^Pinterest/i],
]
const referencePlatform = (meta) => meta.post?.platform || REFERENCE_SOURCES.find(([, re]) => re.test(meta.source || ''))?.[0] || null

function scanMarketReferences() {
  if (!fs.existsSync(OMNI_REFS_ROOT)) return []
  const results = []
  const entries = fs.readdirSync(OMNI_REFS_ROOT, { withFileTypes: true })

  for (const d of entries) {
    if (d.name.startsWith('.')) continue
    const full = path.join(OMNI_REFS_ROOT, d.name)

    if (d.isDirectory()) {
      const meta = safeReadJson(path.join(full, 'meta.json')) || {}
      const dirEntries = fs.readdirSync(full, { withFileTypes: true }).filter(
        (e) => !e.name.startsWith('.') && e.name !== 'meta.json',
      )
      const files = dirEntries
        .map((e) => {
          const fp = path.join(full, e.name)
          try {
            const st = fs.statSync(fp)
            if (!st.isFile()) return null
            const ext = path.extname(e.name).toLowerCase()
            return { name: e.name, ext, size: st.size, mtimeMs: st.mtimeMs, kind: inferMediaKind(ext) }
          } catch {
            return null
          }
        })
        .filter(Boolean)

      const subdirs = dirEntries.filter((e) => e.isDirectory()).map((e) => `${e.name}/`)

      const posterFile = files.find((f) => /^poster\.(jpg|jpeg|png|webp)$/i.test(f.name)) || null
      const nonPosterFiles = files.filter((f) => f.name !== posterFile?.name)

      const primary =
        (meta.file && nonPosterFiles.find((f) => f.name === meta.file)) ||
        nonPosterFiles.find((f) => f.kind === 'image' || f.kind === 'video') ||
        nonPosterFiles[0] ||
        null

      const docEntry = nonPosterFiles.find((f) => f.ext === '.md') || null
      const docContent = docEntry ? safeReadText(path.join(full, docEntry.name)) : null
      const extras = [
        ...nonPosterFiles.filter((f) => f.name !== primary?.name).map((f) => f.name),
        ...subdirs,
      ]

      const kind = meta.kind || primary?.kind || 'other'
      const category =
        meta.category ||
        (kind === 'video' ? '视频/动效' : kind === 'image' ? '封面/海报' : '文案/结构')

      results.push({
        id: meta.id || d.name,
        entryName: d.name,
        title: meta.title || d.name,
        category,
        kind,
        file: primary?.name || null,
        size: primary?.size || 0,
        url: primary
          ? `/references/${encodeURIComponent(d.name)}/${encodeURIComponent(primary.name)}`
          : null,
        posterUrl: posterFile
          ? `/references/${encodeURIComponent(d.name)}/${encodeURIComponent(posterFile.name)}`
          : null,
        source: meta.source || '',
        pageUrl: /^https?:\/\//.test(meta.url || '') ? meta.url : '',
        platform: referencePlatform(meta),
        author: meta.post?.author || '',
        text: meta.post?.text || '',
        publishedAt: meta.post?.publishedAt || '',
        capturedAt: meta.post?.capturedAt || '',
        stats: meta.post?.stats || null,
        accounts: (Array.isArray(meta.projects) ? meta.projects : []).filter((p) => /^[\w-]+$/.test(p) && fs.existsSync(path.join(OMNI_MEDIA_ROOT, p))),
        tags: Array.isArray(meta.tags) ? meta.tags : [],
        takeaways: Array.isArray(meta.takeaways) ? meta.takeaways : [],
        notes: meta.notes || '',
        docName: docEntry?.name || null,
        docContent,
        extras,
        createdAt:
          meta.createdAt ||
          new Date(primary?.mtimeMs || fs.statSync(full).mtimeMs).toISOString().slice(0, 10),
        mtimeMs: primary?.mtimeMs || fs.statSync(full).mtimeMs,
      })
    } else if (d.isFile() || d.isSymbolicLink()) {
      try {
        const st = fs.statSync(full)
        if (!st.isFile()) continue
        const ext = path.extname(d.name).toLowerCase()
        const kind = inferMediaKind(ext)
        if (kind === 'other') continue
        results.push({
          id: d.name,
          entryName: d.name,
          title: d.name.replace(/\.[^.]+$/, ''),
          category: kind === 'video' ? '视频/动效' : kind === 'image' ? '封面/海报' : '文案/结构',
          kind,
          file: d.name,
          size: st.size,
          url: `/references/${encodeURIComponent(d.name)}`,
          source: '本地素材',
          tags: [],
          takeaways: [],
          notes: '',
          createdAt: new Date(st.mtimeMs).toISOString().slice(0, 10),
          mtimeMs: st.mtimeMs,
        })
      } catch {
        // ignore broken symlinks
      }
    }
  }

  return results.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || b.mtimeMs - a.mtimeMs)
}

const accounts = createAccounts({ mediaRoot: OMNI_MEDIA_ROOT })

function scanProjects() {
  const projects = []
  for (const id of mediaAccounts().sort()) {
    const account = accounts.read(id)
    const postsRoot = path.join(OMNI_MEDIA_ROOT, id, 'posts')
    const posts = []

    if (fs.existsSync(postsRoot)) {
      const entries = fs
        .readdirSync(postsRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .sort((a, b) => b.name.localeCompare(a.name))

      for (const entry of entries) {
        const postId = entry.name
        const postDir = path.join(postsRoot, postId)
        const xhsFiles = listFilesInSubdir(postDir, 'xhs')
        const douyinFiles = listFilesInSubdir(postDir, 'douyin')
        const wechatFiles = listFilesInSubdir(postDir, 'wechat')
        const finalFiles = listFilesInSubdir(postDir, '成片')
        const otherPlatformFiles = ['bilibili', 'instagram', 'youtube', 'x'].flatMap((p) => listFilesInSubdir(postDir, p))
        const rawFiles = listFilesInSubdir(postDir, 'raw')

        const draftPath =
          [path.join(postDir, 'raw', 'draft.md'), path.join(postDir, 'draft.md')].find((p) => fs.existsSync(p)) || ''
        const draft = fs.existsSync(draftPath) ? fs.readFileSync(draftPath, 'utf8') : ''
        const { title, summary, goals } = extractDraftMeta(draft, postId)

        const xhsCopyPath = path.join(postDir, 'xhs', 'copy.txt')
        const xhsCopyRaw = fs.existsSync(xhsCopyPath) ? fs.readFileSync(xhsCopyPath, 'utf8') : ''
        const xhsCopy = parseXhsCopy(xhsCopyRaw, title)

        const douyinCopyPath = path.join(postDir, 'douyin', 'copy.txt')
        const douyinCopyRaw = fs.existsSync(douyinCopyPath) ? fs.readFileSync(douyinCopyPath, 'utf8') : ''
        const douyinCopy = parseXhsCopy(douyinCopyRaw, title)

        const publishConfig = loadPostPublishConfig(postDir, xhsCopy, douyinCopy)
        const displayTitle =
          title !== postId
            ? title
            : publishConfig.xhs?.title || publishConfig.douyin?.title || publishConfig.wechat?.title || postId

        const toUrl = (f) => `/media/${encodeURIComponent(id)}/posts/${encodeURIComponent(postId)}/${encodeURIComponent(f.subdir)}/${encodeURIComponent(f.name)}`

        const videos = [...xhsFiles, ...douyinFiles, ...otherPlatformFiles, ...finalFiles]
          .filter((f) => f.kind === 'video')
          .map((f) => ({ ...f, url: toUrl(f) }))

        const covers = [...xhsFiles, ...douyinFiles, ...wechatFiles, ...otherPlatformFiles, ...finalFiles]
          .filter((f) => f.kind === 'image')
          .map((f) => ({ ...f, url: toUrl(f) }))

        const rawVideos = rawFiles
          .filter((f) => f.kind === 'video')
          .map((f) => ({ ...f, url: toUrl(f) }))

        const allRaw = rawFiles.map((f) => ({ ...f, url: toUrl(f) }))

        posts.push({
          id: postId,
          title: displayTitle,
          summary,
          goals,
          draft,
          xhsCopy,
          douyinCopy,
          publishConfig,
          videos,
          covers,
          rawVideos,
          rawFiles: allRaw,
          counts: {
            videos: videos.length,
            covers: covers.length,
            raw: allRaw.length,
            work: countWorkFiles(postDir),
          },
        })
      }
    }

    const totalVideos = posts.reduce((s, p) => s + p.counts.videos, 0)
    const totalCovers = posts.reduce((s, p) => s + p.counts.covers, 0)
    const previewCover =
      posts.flatMap((p) => p.covers)[0]?.url || null

    projects.push({
      id,
      name: account.name || id,
      project: { id: account.project, name: accounts.read(account.project).name || account.project },
      iconUrl: account.avatarUrl,
      profile: account.profile,
      previewCover,
      counts: {
        posts: posts.length,
        videos: totalVideos,
        covers: totalCovers,
      },
      posts,
      schedule: readSchedule(id),
      research: listReports(OMNI_MEDIA_ROOT, id),
    })
  }

  return {
    defaultProject: projects[0]?.id || null,
    projects,
    assets: scanAssets(),
    skills: scanSkills(skillRoots()),
    voices: voice.owners(),
    aiVoice: voice.ai(),
    stale: isStale(),
    marketReferences: scanMarketReferences(),
  }
}

function serveFile(req, res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404)
    res.end('Not Found')
    return
  }
  const stat = fs.statSync(filePath)
  const ext = path.extname(filePath).toLowerCase()
  const contentType = MIME[ext] || 'application/octet-stream'
  const range = req.headers.range

  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/)
    const start = match && match[1] ? parseInt(match[1], 10) : 0
    const end = match && match[2] ? parseInt(match[2], 10) : stat.size - 1
    if (start >= stat.size || end >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
      res.end()
      return
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    })
    fs.createReadStream(filePath, { start, end }).pipe(res)
    return
  }

  res.writeHead(200, {
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'Cache-Control': 'no-cache',
  })
  fs.createReadStream(filePath).pipe(res)
}

const analytics = createAnalytics({
  mediaRoot: OMNI_MEDIA_ROOT,
  matchPosts: createPostMatcher(OMNI_MEDIA_ROOT),
})

const cover = createCover({
  mediaRoot: OMNI_MEDIA_ROOT,
  // 还没有 publish.json 时，平台文件夹里已有的文案要一起带上，不然存一次就冲掉了
  loadConfig: (postDir) => {
    const copy = (platform) => {
      const file = path.join(postDir, platform, 'copy.txt')
      return parseXhsCopy(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '')
    }
    return { ...loadPostPublishConfig(postDir, copy('xhs'), copy('douyin')), updatedAt: safeReadJson(path.join(postDir, 'publish.json'))?.updatedAt }
  },
  saveConfig: savePostPublishConfig,
})
const postAssets = createPostAssets({ mediaRoot: OMNI_MEDIA_ROOT })
const voice = createVoice({ root: OMNI_ROOT, mediaRoot: OMNI_MEDIA_ROOT })

const forecasts = createForecasts(OMNI_MEDIA_ROOT, analytics.read)

const newPost = createPosts({ mediaRoot: OMNI_MEDIA_ROOT, schedule: { read: readSchedule, update: updateSchedule }, renameForecast: forecasts.rename })

const access = createAccess({
  port: PORT,
  extensionDir: EXTENSION_DIR,
})

// 启动之后代码又改过，就让页面提示重启
const STARTED_AT = Date.now()
function isStale() {
  return [...fs.readdirSync(__dirname).filter((f) => f.endsWith('.mjs')), '../src/finance/ledger.mjs', '../src/forecast/forecast.mjs', '../src/locked.mjs', '../src/workspace.mjs', '../src/voice/voiceover.mjs', '../src/voice/engine.mjs', '../src/voice/library.mjs', '../src/voice/script.mjs', '../src/voice/wav.mjs', '../src/voice/record.mjs'].some((name) => {
    try {
      return fs.statSync(new URL(name, import.meta.url)).mtimeMs > STARTED_AT
    } catch {
      return false
    }
  })
}

const live = createLive({ distDir: DIST_DIR, pendingJob: () => (syncJobs.active() ? syncJobs.current() : null) })
const syncJobs = createSyncJobs({ home: OMNI_ROOT, platformKeys: PLATFORM_KEYS, hasAccount: (id) => mediaAccounts().includes(id), announce: live.announce })

const server = http.createServer((req, res) => {
  let urlObj
  let pathname
  try {
    urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`)
    pathname = decodeURIComponent(urlObj.pathname)
  } catch {
    // 坏网址不能让整个 Studio 停掉
    res.writeHead(400)
    res.end('Bad Request')
    return
  }
  if (!access.check(req, res, pathname)) return
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  if (req.method === 'POST' && pathname === '/api/publish-grant') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      let code = 200
      let data
      try {
        data = access.allowPublish(req.headers.origin, JSON.parse(body || '{}'))
      } catch (err) {
        code = 400
        data = { error: String(err?.message || err) }
      }
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    })
    return
  }

  if (handleCollect(req, res, pathname, urlObj.searchParams, OMNI_REFS_ROOT)) return

  if (req.method === 'GET' && pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify({ app: 'ooomni' }))
    return
  }
  if (live.handle(req, res, pathname)) return
  if (syncJobs.handle(req, res, pathname)) return
  if (handleExtension(req, res, pathname)) return
  if (handleResearch(req, res, pathname, urlObj.searchParams, { mediaRoot: OMNI_MEDIA_ROOT, refsRoot: OMNI_REFS_ROOT })) return
  if (accounts.handle(req, res, pathname, urlObj.searchParams)) return
  if (analytics.handle(req, res, pathname, urlObj.searchParams)) return

  if (req.method === 'POST' && pathname === '/api/publish-config') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}')
        const { projectId, postId, config } = payload
        if (
          !projectId ||
          !postId ||
          String(projectId).includes('..') ||
          String(projectId).includes('/') ||
          String(postId).includes('..') ||
          String(postId).includes('/')
        ) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: '无效的 projectId 或 postId' }))
          return
        }
        const postDir = path.resolve(OMNI_MEDIA_ROOT, String(projectId), 'posts', String(postId))
        if (!postDir.startsWith(OMNI_MEDIA_ROOT + path.sep) || !fs.existsSync(postDir)) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: '作品目录不存在' }))
          return
        }
        const saved = savePostPublishConfig(postDir, config)
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: true, publishConfig: saved }))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: String(err?.message || err) }))
      }
    })
    return
  }

  if (req.method === 'POST' && pathname === '/api/draft') {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}')
        const { projectId, postId, content } = payload
        if (
          !projectId ||
          !postId ||
          String(projectId).includes('..') ||
          String(projectId).includes('/') ||
          String(postId).includes('..') ||
          String(postId).includes('/') ||
          typeof content !== 'string'
        ) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: '无效的草稿参数' }))
          return
        }
        const postDir = path.resolve(OMNI_MEDIA_ROOT, String(projectId), 'posts', String(postId))
        if (!postDir.startsWith(OMNI_MEDIA_ROOT + path.sep) || !fs.existsSync(postDir)) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: '作品目录不存在' }))
          return
        }
        const rawDraft = path.join(postDir, 'raw', 'draft.md')
        const rootDraft = path.join(postDir, 'draft.md')
        const targetPath = fs.existsSync(rawDraft)
          ? rawDraft
          : fs.existsSync(rootDraft)
            ? rootDraft
            : rawDraft
        fs.mkdirSync(path.dirname(targetPath), { recursive: true })
        fs.writeFileSync(targetPath, content, 'utf8')
        const meta = extractDraftMeta(content, String(postId))
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: true, draft: content, ...meta }))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: String(err?.message || err) }))
      }
    })
    return
  }

  if (req.method === 'POST' && pathname === '/api/schedule') {
    // body: { projectId, item } to add or change one, { projectId, remove: id } to delete one
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}')
        const projectId = String(payload.projectId || '')
        if (!/^[\w-]+$/.test(projectId) || !fs.existsSync(path.join(OMNI_MEDIA_ROOT, projectId))) {
          throw new Error('项目不存在')
        }
        const schedule = updateSchedule(projectId, payload)
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: true, schedule }))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: String(err?.message || err) }))
      }
    })
    return
  }

  if (cover.handle(req, res, pathname, urlObj.searchParams)) return
  if (postAssets.handle(req, res, pathname, urlObj.searchParams)) return
  if (voice.handle(req, res, pathname, urlObj.searchParams, serveFile)) return

  if (req.method === 'GET' && pathname === '/api/files') {
    // ?projectId=&postId=&dir=：创作专区里的一个文件夹
    const send = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    try {
      send(200, listWorkFiles(Object.fromEntries(new URL(req.url, 'http://localhost').searchParams)))
    } catch (err) {
      send(400, { error: String(err?.message || err) })
    }
    return
  }

  if (pathname === '/api/finance' && (req.method === 'GET' || req.method === 'POST')) {
    // GET ?projectId=；POST { projectId, entry, again? } 记一笔或改一笔，{ projectId, remove: id } 删一笔
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const payload = req.method === 'GET' ? { projectId: new URL(req.url, 'http://localhost').searchParams.get('projectId') } : JSON.parse(body || '{}')
        const { projectId, entry, remove, again } = payload
        if (remove) ledger.remove(projectId, remove)
        else if (entry?.id) ledger.update(projectId, entry.id, entry)
        else if (entry) ledger.add(projectId, entry, { again: again === true })
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify({ entries: ledger.list(projectId), categories: CATEGORIES }))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: String(err?.message || err) }))
      }
    })
    return
  }

  if (pathname === '/api/forecast' && (req.method === 'GET' || req.method === 'POST')) {
    // GET ?projectId=；POST { projectId, item, guesses: [{ platform, views, why }] } 记下我的预测，{ projectId, item, platform, lesson } 写学到了什么
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const b = req.method === 'GET' ? { projectId: new URL(req.url, 'http://localhost').searchParams.get('projectId') } : JSON.parse(body || '{}')
        if (typeof b.lesson === 'string') forecasts.lesson(b.projectId, { item: b.item, platform: b.platform, text: b.lesson })
        for (const g of Array.isArray(b.guesses) ? b.guesses : []) forecasts.guess(b.projectId, { ...g, item: b.item, by: 'me' })
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify(forecasts.readAs('me', b.projectId)))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: String(err?.message || err) }))
      }
    })
    return
  }

  if (req.method === 'POST' && pathname === '/api/posts') {
    // body: { projectId, title, note?, from? }：新建一条作品；from 是排期里的一条
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const postId = newPost(JSON.parse(body || '{}'))
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ postId }))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: String(err?.message || err) }))
      }
    })
    return
  }

  if (req.method === 'POST' && pathname === '/api/starter') {
    starting ??= installStarter().finally(() => { starting = null })
    starting.then(
      (r) => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(r)) },
      (err) => { res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: String(err?.message || err) })) },
    )
    return
  }

  if (req.method === 'POST' && pathname === '/api/assets') {
    // body: { key, tags?, use?, mood?, title?, note?, account? }; account '' = 公共; key is the path relative to the content folder
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const edit = JSON.parse(body || '{}')
        const cat = readCatalog()
        const rec = cat.assets[edit.key]
        if (!rec) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ error: `不在 catalog 里，先运行 ${CMD} assets scan` }))
          return
        }
        for (const f of ['tags', 'use', 'mood']) {
          if (Array.isArray(edit[f])) rec[f] = [...new Set(edit[f].map((t) => String(t).trim()).filter(Boolean))]
        }
        for (const f of ['title', 'note']) if (typeof edit[f] === 'string') rec[f] = edit[f].trim()
        if (edit.account !== undefined) {
          checkOwner(OMNI_MEDIA_ROOT, edit.account)
          const value = ownerRecord(edit.account, edit.key)
          if (value) rec.account = value
          else delete rec.account
        }
        rec.tagged = new Date().toISOString().slice(0, 10)
        writeCatalog(cat)
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: true, key: edit.key, record: rec }))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: String(err?.message || err) }))
      }
    })
    return
  }

  if (req.method === 'POST' && pathname === '/api/skills') {
    // body: { path, account }；只改 SKILL.md 里的归属
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      try {
        const { path: dir, account } = JSON.parse(body || '{}')
        checkOwner(OMNI_MEDIA_ROOT, account)
        setSkillOwner(skillRoots(), dir, account)
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: true }))
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ error: String(err?.message || err) }))
      }
    })
    return
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/audio/')) {
    const parts = pathname.slice('/api/audio/'.length).split('/')
    const category = parts[0]
    const filename = parts.slice(1).join('/')
    if (!['sfx', 'bgm'].includes(category) || !filename || filename.includes('..') || filename.includes('/')) {
      res.writeHead(400)
      res.end('Invalid audio path')
      return
    }
    const target = path.resolve(OMNI_AUDIO_ROOT, category, filename)
    if (!target.startsWith(path.join(OMNI_AUDIO_ROOT, category))) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    if (fs.existsSync(target) && fs.statSync(target).isFile()) {
      fs.unlinkSync(target)
    }
    const cat = readCatalog()
    if (cat.assets[`audio/${category}/${filename}`]) {
      delete cat.assets[`audio/${category}/${filename}`]
      writeCatalog(cat)
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ deleted: true, category, name: filename }))
    return
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/references/')) {
    const entryName = pathname.slice('/api/references/'.length)
    if (!entryName || entryName.includes('..') || entryName.includes('/')) {
      res.writeHead(400)
      res.end('Invalid reference path')
      return
    }
    const target = path.resolve(OMNI_REFS_ROOT, entryName)
    if (!target.startsWith(OMNI_REFS_ROOT + path.sep)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true })
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ deleted: true, entryName }))
    return
  }

  if (pathname === '/api/references') {
    const payload = JSON.stringify({ marketReferences: scanMarketReferences() })
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(payload)
    return
  }

  if (pathname === '/api/projects') {
    const payload = JSON.stringify(scanProjects())
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(payload)
    return
  }

  if (pathname.startsWith('/references/')) {
    const rel = pathname.slice('/references/'.length)
    const target = path.resolve(OMNI_REFS_ROOT, rel)
    if (!target.startsWith(OMNI_REFS_ROOT)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    if (fs.existsSync(target) && fs.statSync(target).isFile()) {
      serveFile(req, res, target)
      return
    }
  }

  if (pathname.startsWith('/audio/')) {
    const rel = pathname.slice('/audio/'.length)
    const target = path.resolve(OMNI_AUDIO_ROOT, rel)
    if (!target.startsWith(OMNI_AUDIO_ROOT)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    if (fs.existsSync(target) && fs.statSync(target).isFile()) {
      serveFile(req, res, target)
      return
    }
  }

  if (pathname.startsWith('/library/')) {
    // 只给素材文件夹里的，和 catalog 登记过的文件
    const key = path.posix.normalize(pathname.slice('/library/'.length))
    const allowed =
      Boolean(assetCategory(key)) &&
      (libraryDirs().some((dir) => key.startsWith(`${dir}/`)) || Object.hasOwn(readCatalog().assets, key))
    if (key.startsWith('..') || path.isAbsolute(key) || !allowed) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    serveFile(req, res, path.join(OMNI_ROOT, key))
    return
  }

  if (pathname.startsWith('/media/')) {
    const rel = pathname.slice('/media/'.length)
    const target = path.resolve(OMNI_MEDIA_ROOT, rel)
    if (!target.startsWith(OMNI_MEDIA_ROOT)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    serveFile(req, res, target)
    return
  }

  const staticTarget = path.resolve(DIST_DIR, pathname.slice(1))
  if (pathname !== '/index.html' && staticTarget.startsWith(DIST_DIR + path.sep) && fs.existsSync(staticTarget) && fs.statSync(staticTarget).isFile()) {
    serveFile(req, res, staticTarget)
    return
  }

  serveIndex(res, { home: short(OMNI_ROOT) })
})

server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err
  console.error(`端口 ${PORT} 已经被占用，多半是 Studio 已经开着了：http://127.0.0.1:${PORT}`)
  process.exit(78) // 重开也没用，后台不用再试
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Ooomni Studio running at http://127.0.0.1:${PORT}`)
})
