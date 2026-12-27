// 作品数据：media/<账号>/analytics/
//   snapshots/<时间>.json  每次同步的原始结果，只增加不改，趋势从这里算
//   latest.json            每个平台最近一次的数据；只同步一个平台不会动到别的平台
//   pending.json           还没确认是不是这个账号的数据，点了确认才算数
//   posts.json             单条帖子的评论和详情页上的数字
//   links.json             手动指定的「这条帖子对应哪个作品」
// 平台账号的绑定写在 media/<账号>/account.json 的 platforms 里。
import fs from 'node:fs'
import path from 'node:path'

export const PLATFORM_KEYS = ['xhs', 'douyin', 'bilibili', 'wechat', 'instagram', 'youtube', 'x']
const METRICS = ['views', 'likes', 'comments', 'collects', 'shares', 'newFollowers']
const MAX_SNAPSHOTS_READ = 200

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) ?? fallback
  } catch {
    return fallback
  }
}

/** 先写临时文件再改名，写到一半断掉也不会留下坏文件。 */
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
  fs.renameSync(tmp, file)
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const text = (v, max) => String(v ?? '').trim().slice(0, max)
const httpUrl = (v) => (/^https?:\/\//.test(String(v || '')) ? String(v).slice(0, 2000) : '')

function cleanIdentity(raw) {
  const id = text(raw?.id, 120)
  if (!id) return null
  return {
    id,
    name: text(raw.name, 80) || id,
    handle: text(raw.handle, 80),
    avatarUrl: httpUrl(raw.avatarUrl),
    followers: num(raw.followers),
  }
}

export const itemKey = (platform, id) => `${platform}:${id}`

export function createAnalytics({ mediaRoot, matchPosts }) {
  const accountDir = (id) => {
    if (!/^[\w-]+$/.test(String(id || '')) || !fs.existsSync(path.join(mediaRoot, id))) throw new Error('账号不存在')
    return path.join(mediaRoot, id)
  }
  const file = (id, name) => path.join(accountDir(id), 'analytics', name)
  const accountFile = (id) => path.join(accountDir(id), 'account.json')
  const platformKey = (p) => {
    if (!PLATFORM_KEYS.includes(p)) throw new Error('不支持的平台')
    return p
  }
  const bindingsOf = (id) => readJson(accountFile(id), {}).platforms || {}

  function setBinding(id, platform, binding) {
    const f = accountFile(id)
    // 读坏了就停下，不能拿空内容盖掉手写的 account.json
    const account = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { name: id }
    account.platforms = { ...account.platforms }
    if (binding) account.platforms[platform] = binding
    else delete account.platforms[platform]
    writeJson(f, account)
  }

  /** 这个平台账号已经绑在别的账号上了吗 */
  function ownerOf(platform, identityId, exceptId) {
    for (const d of fs.readdirSync(mediaRoot, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name === exceptId || !/^[\w-]+$/.test(d.name)) continue
      if (bindingsOf(d.name)[platform]?.id === identityId) return readJson(accountFile(d.name), {}).name || d.name
    }
    return null
  }

  function cleanPlatform(platform, raw, identity) {
    const items = (Array.isArray(raw?.items) ? raw.items : []).slice(0, 200).map((item) => ({ ...item, url: httpUrl(item.url) }))
    return {
      ...raw,
      platform,
      // 公众号的网址里带会话 token，只留问号前面的部分
      sourceUrl: String(raw?.sourceUrl || '').split(/[?#]/)[0],
      account: identity,
      accountId: identity?.id || null,
      count: items.length,
      items,
    }
  }

  function store(id, syncedAt, platforms) {
    if (Object.keys(platforms).length === 0) return
    let stamp = syncedAt.replace(/[:.]/g, '-').slice(0, 23)
    while (fs.existsSync(file(id, `snapshots/${stamp}.json`))) stamp += '_'
    writeJson(file(id, `snapshots/${stamp}.json`), { projectId: id, syncedAt, platforms })
    const latest = readJson(file(id, 'latest.json'), {})
    writeJson(file(id, 'latest.json'), { projectId: id, syncedAt, platforms: { ...latest.platforms, ...platforms } })
  }

  function refreshBinding(id, platform, identity) {
    if (!identity) return
    const old = bindingsOf(id)[platform]
    setBinding(id, platform, { ...old, ...identity, followers: identity.followers ?? old?.followers ?? null })
  }

  function save(id, payload) {
    accountDir(id)
    const syncedAt = Number.isNaN(Date.parse(payload.syncedAt)) ? new Date().toISOString() : new Date(payload.syncedAt).toISOString()
    const bindings = bindingsOf(id)
    const pending = readJson(file(id, 'pending.json'), {})
    const accepted = {}
    const waiting = {}
    const rejected = {}

    for (const [platform, raw] of Object.entries(payload.platforms || {})) {
      if (!PLATFORM_KEYS.includes(platform)) continue
      const identity = cleanIdentity(raw?.account)
      const bound = bindings[platform]
      const owner = identity && ownerOf(platform, identity.id, id)
      if (owner) {
        rejected[platform] = `浏览器里登录的是「${identity.name}」，它绑在「${owner}」上，没有记进来`
      } else if (bound && identity && bound.id && bound.id !== identity.id) {
        rejected[platform] = `浏览器里登录的是「${identity.name}」，这里绑的是「${bound.name}」，没有记进来`
      } else {
        const data = cleanPlatform(platform, raw, identity)
        if (bound && (bound.id || null) === (identity?.id || null)) {
          accepted[platform] = data
          delete pending[platform]
        } else {
          waiting[platform] = identity?.name || null
          pending[platform] = { syncedAt, identity, data }
        }
      }
    }

    store(id, syncedAt, accepted)
    for (const [platform, data] of Object.entries(accepted)) refreshBinding(id, platform, data.account)
    if (Object.keys(waiting).length || Object.keys(accepted).length) writeJson(file(id, 'pending.json'), pending)
    return { syncedAt, accepted: Object.keys(accepted), waiting, rejected }
  }

  /** 确认暂存的数据就是这个账号的：绑定，然后收进来 */
  function confirm(id, platform) {
    platformKey(platform)
    const pending = readJson(file(id, 'pending.json'), {})
    const p = pending[platform]
    if (!p) throw new Error('没有等确认的数据，先同步一次')
    const owner = p.identity && ownerOf(platform, p.identity.id, id)
    if (owner) throw new Error(`这个号已经绑在「${owner}」上`)
    // 没读到是哪个号时，已有的绑定不能被冲掉
    const bound = bindingsOf(id)[platform]
    const identity = p.identity || (bound?.id ? bound : null)
    setBinding(id, platform, { ...(identity || { id: null, name: '', handle: '', avatarUrl: '', followers: null }), boundAt: new Date().toISOString() })
    store(id, p.syncedAt, { [platform]: { ...p.data, accountId: identity?.id || null } })
    delete pending[platform]
    writeJson(file(id, 'pending.json'), pending)
  }

  function discard(id, platform) {
    const pending = readJson(file(id, 'pending.json'), {})
    delete pending[platformKey(platform)]
    writeJson(file(id, 'pending.json'), pending)
  }

  /** 解绑只去掉绑定，数据留着；绑回同一个号就又看得到 */
  const unbind = (id, platform) => setBinding(id, platformKey(platform), null)

  const visible = (bindings, platform, data) => Boolean(bindings[platform]) && (bindings[platform].id || null) === (data?.accountId || null)

  function savePost(id, { platform, itemId, url, metrics, comments, supportsComments }) {
    const bindings = bindingsOf(id)
    const data = readJson(file(id, 'latest.json'), {}).platforms?.[platformKey(platform)]
    if (!visible(bindings, platform, data) || !data.items.some((it) => it.id === itemId)) throw new Error('这个账号里没有这条帖子')
    const posts = readJson(file(id, 'posts.json'), {})
    const key = itemKey(platform, itemId)
    const cleanMetrics = Object.fromEntries(Object.entries(metrics || {}).filter(([k, v]) => /^\w{1,30}$/.test(k) && num(v) !== null))
    posts[key] = {
      ...posts[key],
      syncedAt: new Date().toISOString(),
      url: httpUrl(url) || posts[key]?.url || '',
      metrics: Object.keys(cleanMetrics).length ? cleanMetrics : posts[key]?.metrics || {},
    }
    if (supportsComments !== false && Array.isArray(comments)) {
      posts[key].comments = comments.slice(0, 300).map((c) => ({
        author: text(c?.author, 80),
        text: text(c?.text, 2000),
        time: text(c?.time, 60),
        likes: num(c?.likes),
      })).filter((c) => c.text)
      posts[key].commentsAt = posts[key].syncedAt
    }
    writeJson(file(id, 'posts.json'), posts)
    return { comments: posts[key].comments?.length ?? null }
  }

  function link(id, platform, itemId, postId) {
    platformKey(platform)
    if (postId && !/^[\w-]+$/.test(postId)) throw new Error('作品编号不对')
    const links = readJson(file(id, 'links.json'), {})
    links[itemKey(platform, text(itemId, 200))] = postId || null
    writeJson(file(id, 'links.json'), links)
  }

  function read(id) {
    const bindings = bindingsOf(id)
    const latest = readJson(file(id, 'latest.json'), {})
    const posts = readJson(file(id, 'posts.json'), {})
    const links = readJson(file(id, 'links.json'), {})
    const match = matchPosts(id)

    const platforms = {}
    for (const [platform, data] of Object.entries(latest.platforms || {})) {
      if (!visible(bindings, platform, data)) continue
      platforms[platform] = {
        scrapedAt: data.scrapedAt || latest.syncedAt,
        items: data.items.map((item) => {
          const key = itemKey(platform, item.id)
          const detail = posts[key]
          const metrics = { ...item.metrics }
          // 详情页读到的数字：比列表新就用它，否则只补列表里没有的
          const newer = Date.parse(detail?.syncedAt) > Date.parse(data.scrapedAt || latest.syncedAt)
          for (const [k, v] of Object.entries(detail?.metrics || {})) if (newer || metrics[k] == null) metrics[k] = v
          return {
            platform,
            id: item.id,
            title: item.title || '',
            publishTime: item.publishTime || '',
            duration: item.duration || null,
            coverUrl: httpUrl(item.coverUrl),
            url: item.url || detail?.url || '',
            metrics,
            postId: key in links ? links[key] : match(item),
            comments: detail?.comments || null,
            commentsAt: detail?.commentsAt || null,
          }
        }),
      }
    }

    const trends = {} // 平台 -> [{ at, views, likes, …, followers }]
    const itemTrends = {} // 平台:id -> [{ at, views, likes, comments, collects, shares }]
    let files = []
    try {
      files = fs.readdirSync(file(id, 'snapshots')).filter((f) => f.endsWith('.json')).sort().slice(-MAX_SNAPSHOTS_READ)
    } catch {
      // 还没同步过
    }
    const snapshots = files
      .map((f) => readJson(file(id, `snapshots/${f}`), null))
      .filter((s) => s?.platforms)
      .sort((a, b) => a.syncedAt.localeCompare(b.syncedAt))
    for (const s of snapshots) {
      for (const [platform, data] of Object.entries(s.platforms)) {
        if (!visible(bindings, platform, data)) continue
        const point = { at: s.syncedAt, followers: data.account?.followers ?? null }
        for (const m of METRICS) {
          const known = data.items.map((it) => num(it.metrics?.[m])).filter((v) => v !== null)
          point[m] = known.length ? known.reduce((a, b) => a + b, 0) : null
        }
        ;(trends[platform] ||= []).push(point)
        for (const it of data.items) {
          if (!it.id) continue
          ;(itemTrends[itemKey(platform, it.id)] ||= []).push({
            at: s.syncedAt,
            views: num(it.metrics?.views),
            likes: num(it.metrics?.likes),
            comments: num(it.metrics?.comments),
            collects: num(it.metrics?.collects),
            shares: num(it.metrics?.shares),
          })
        }
      }
    }

    const pending = Object.fromEntries(
      Object.entries(readJson(file(id, 'pending.json'), {})).map(([p, v]) => [p, { syncedAt: v.syncedAt, identity: v.identity, count: v.data?.count || 0 }]),
    )
    return { ok: true, projectId: id, bindings, pending, platforms, trends, itemTrends }
  }

  /** 返回 true 表示已经处理了这个请求 */
  function handle(req, res, pathname, params) {
    if (pathname !== '/api/analytics' && !pathname.startsWith('/api/analytics/')) return false
    const send = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    const run = (fn) => {
      try {
        send(200, fn())
      } catch (err) {
        send(400, { error: String(err?.message || err) })
      }
    }
    if (req.method === 'GET' && pathname === '/api/analytics') {
      run(() => read(params.get('projectId')))
      return true
    }
    if (req.method !== 'POST') {
      send(405, { error: '不支持' })
      return true
    }
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size <= 20 * 1024 * 1024) chunks.push(c)
    })
    req.on('end', () =>
      run(() => {
        if (size > 20 * 1024 * 1024) throw new Error('数据太大')
        const b = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
        const id = b.projectId
        if (pathname === '/api/analytics/sync') return { ok: true, ...save(id, b) }
        if (pathname === '/api/analytics/post') return { ok: true, ...savePost(id, b) }
        if (pathname === '/api/analytics/confirm') confirm(id, b.platform)
        else if (pathname === '/api/analytics/discard') discard(id, b.platform)
        else if (pathname === '/api/analytics/unbind') unbind(id, b.platform)
        else if (pathname === '/api/analytics/link') link(id, b.platform, b.itemId, b.postId)
        else throw new Error('没有这个接口')
        return read(id)
      }),
    )
    return true
  }

  return { save, confirm, discard, unbind, savePost, link, read, handle }
}
