// 单条帖子：打开它的页面，读页面上显示的评论和数字。只读，不点赞、不回复、不碰 Cookie。
// 注入到页面里的函数要自成一体，不能引用外面的变量。

const HOSTS = {
  xhs: 'https://www.xiaohongshu.com',
  douyin: 'https://www.douyin.com',
  bilibili: 'https://www.bilibili.com',
  instagram: 'https://www.instagram.com',
  youtube: 'https://www.youtube.com',
  x: 'https://x.com',
}
export const canReadComments = (platform) => platform in HOSTS

const squash = (s) => String(s || '').replace(/\s+/g, '')

/** 直接能打开的帖子网址；小红书和抖音的要先在自己的主页里找 */
export function directUrl({ platform, id, url }) {
  if (!canReadComments(platform)) return ''
  if (platform === 'bilibili') return /^BV[0-9A-Za-z]+$/.test(id) ? `${HOSTS.bilibili}/video/${id}` : ''
  if (platform === 'youtube') return /^[\w-]{6,20}$/.test(id) ? `${HOSTS.youtube}/watch?v=${id}` : ''
  try {
    const u = new URL(url)
    return u.origin === HOSTS[platform] ? u.href : ''
  } catch {
    return ''
  }
}

/** 这个网页是不是这条帖子 */
export function isPostPage({ platform, id, title }, tab) {
  let u
  try {
    u = new URL(tab?.url || '')
  } catch {
    return false
  }
  if (u.origin !== HOSTS[platform]) return false
  if (platform === 'douyin') {
    const want = squash(title).slice(0, 12)
    return /\/(video|note)\/\d+/.test(u.pathname) && want.length >= 4 && squash(tab.title).includes(want)
  }
  return Boolean(id) && (u.pathname + u.search).includes(id)
}

// ---------- 页面里执行 ----------

/** 在自己的主页里找这条帖子的链接；还不在主页就先返回主页地址 */
export async function findInProfile({ platform, id, title }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const flat = (s) => String(s || '').replace(/\s+/g, '')
  const want = flat(title).slice(0, 12)
  const onProfile = platform === 'xhs' ? location.pathname.startsWith('/user/profile/') : location.pathname.startsWith('/user/self')
  for (let i = 0; i < 12; i += 1) {
    if (!onProfile) {
      const me = [...document.querySelectorAll('a[href*="/user/profile/"]')].find((a) => /^我$/.test(a.textContent.trim()) || a.closest('.side-bar, .side-bar-component, .channel-list'))
      if (me) return { profile: me.href.split('?')[0] }
    } else {
      const hit = [...document.querySelectorAll('a[href]')].find((a) =>
        platform === 'xhs'
          ? a.href.includes(id) && a.href.includes('xsec_token')
          : /\/(video|note)\/\d+/.test(a.href) && want.length >= 4 && flat(`${a.textContent}${a.querySelector('img')?.alt || ''}`).includes(want),
      )
      if (hit) return { post: hit.href }
      window.scrollBy(0, innerHeight * 1.5)
    }
    await sleep(900)
  }
  return {}
}

export async function readPostPage({ platform, id, limit }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const count = (raw) => {
    const m = String(raw ?? '').replace(/[,\s]/g, '').match(/^(\d+(?:\.\d+)?)([万亿kKmMwW]?)/)
    return m ? Math.round(Number(m[1]) * ({ 万: 1e4, w: 1e4, 亿: 1e8, k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1)) : null
  }
  const txt = (el, sel) => (sel ? el?.querySelector(sel) : el)?.innerText?.trim() || ''
  const page = (document.body?.innerText || '').slice(0, 3000)
  if (/安全验证|请完成验证|拖动.*滑块/.test(page.slice(0, 600))) return { ok: false, code: 'captcha', error: '平台要求安全验证，先手动过一下再同步' }

  if (platform === 'bilibili') {
    const api = async (p) => (await fetch(`https://api.bilibili.com${p}`, { credentials: 'include' })).json()
    const view = await api(`/x/web-interface/view?bvid=${encodeURIComponent(id)}`)
    if (view.code !== 0) return { ok: false, error: `B站没有返回这条视频：${view.message || view.code}` }
    const s = view.data.stat || {}
    const comments = []
    let commentsOk = true
    for (let pn = 1; comments.length < limit && pn <= 5; pn += 1) {
      const r = await api(`/x/v2/reply?type=1&oid=${view.data.aid}&sort=0&pn=${pn}&ps=20`)
      if (r.code !== 0) {
        commentsOk = pn > 1
        break
      }
      const list = r.data?.replies || []
      for (const c of list) comments.push({ author: c.member?.uname, text: c.content?.message, time: new Date(c.ctime * 1000).toISOString(), likes: c.like })
      if (list.length < 20) break
      await sleep(500)
    }
    return {
      ok: true,
      metrics: { views: s.view, likes: s.like, comments: s.reply, collects: s.favorite, shares: s.share, coins: s.coin, danmaku: s.danmaku },
      comments: commentsOk ? comments : null,
    }
  }

  const readers = {
    xhs: {
      ready: '.comments-container, .note-content, #noteContainer',
      scroller: '.note-scroller',
      end: /- THE END -|这是一片荒地/,
      items: () => [...document.querySelectorAll('.comment-item')].map((el) => ({
        author: txt(el, '.author .name, .author-wrapper .name'),
        text: txt(el, '.content .note-text, .content'),
        time: txt(el, '.date span, .date'),
        likes: count(txt(el, '.like .count')) ?? 0,
      })),
      metrics: () => ({
        likes: count(txt(document, '.interact-container .like-wrapper .count, .engage-bar .like-wrapper .count')),
        collects: count(txt(document, '.interact-container .collect-wrapper .count, .engage-bar .collect-wrapper .count')),
        comments: count(txt(document, '.interact-container .chat-wrapper .count, .engage-bar .chat-wrapper .count')),
      }),
    },
    douyin: {
      ready: '[data-e2e="comment-list"], [data-e2e="video-detail"], [data-e2e="detail-video-info"]',
      end: /暂时没有更多评论|暂无评论/,
      items: () => [...document.querySelectorAll('[data-e2e="comment-item"]')].map((el) => {
        const lines = txt(el).split('\n').map((s) => s.trim()).filter(Boolean)
        const at = lines.findIndex((l) => /(前|\d{1,2}-\d{1,2}|昨天|刚刚).*(·|$)/.test(l) && l.length < 30)
        return {
          author: lines[0] || '',
          text: lines.slice(1, at > 1 ? at : undefined).filter((l) => l !== '...' && l !== '作者').join('\n'),
          time: at > 1 ? lines[at] : '',
          likes: at > 0 ? count(lines[at + 1]) : null,
        }
      }),
      metrics: () => ({
        likes: count(txt(document, '[data-e2e="video-player-digg"]')),
        comments: count(txt(document, '[data-e2e="feed-comment-icon"]')),
        collects: count(txt(document, '[data-e2e="video-player-collect"]')),
        shares: count(txt(document, '[data-e2e="video-player-share"]')),
      }),
    },
    youtube: {
      ready: 'ytd-watch-metadata, ytd-reel-video-renderer',
      items: () => [...document.querySelectorAll('ytd-comment-thread-renderer')].map((el) => ({
        author: txt(el, '#author-text'),
        text: txt(el, '#content-text'),
        time: txt(el, '#published-time-text'),
        likes: count(txt(el, '#vote-count-middle')) ?? 0,
      })),
      metrics: () => ({}),
    },
    instagram: {
      ready: 'main time',
      // 每条评论的时间都链到 /c/<编号>/
      items: () => [...document.querySelectorAll('a[href*="/c/"] time')].map((time) => {
        let box = time.closest('a').parentElement
        while (box && !box.querySelector('a[href^="/"]:not([href*="/c/"])')) box = box.parentElement
        while (box?.parentElement && box.parentElement.querySelectorAll('a[href*="/c/"] time').length === 1) box = box.parentElement
        const author = [...(box?.querySelectorAll('a[href^="/"]') || [])].map((a) => a.innerText.trim()).find(Boolean) || ''
        // 正文是最长的那段文字，不在按钮和时间链接里
        const body = [...(box?.querySelectorAll('span') || [])]
          .filter((el) => !el.closest('a, button, [role="button"]') && !el.querySelector('time, button, [role="button"]'))
          .map((el) => el.innerText.trim())
          .filter((t) => t && t !== author)
          .sort((a, b) => b.length - a.length)[0] || ''
        const like = [...(box?.querySelectorAll('button, [role="button"], span') || [])].map((el) => el.innerText.trim()).find((t) => /^[\d,.]+\s*(likes?|次赞)$/i.test(t))
        return { author, text: body, time: time.dateTime || '', likes: count(like) ?? 0 }
      }),
      metrics: () => {
        const d = document.querySelector('meta[property="og:description"], meta[name="description"]')?.content || ''
        return {
          likes: count(d.match(/([\d.,]+[KMkm万]?)\s*(?:likes?|次赞)/)?.[1]),
          comments: count(d.match(/([\d.,]+[KMkm万]?)\s*(?:comments?|条评论)/)?.[1]),
        }
      },
    },
    x: {
      ready: 'article[data-testid="tweet"]',
      items: () => [...document.querySelectorAll('article[data-testid="tweet"]')]
        .filter((el) => {
          const own = el.querySelector('time')?.closest('a')?.getAttribute('href') || ''
          return own && !own.includes(id)
        })
        .map((el) => ({
          author: txt(el, '[data-testid="User-Name"]').split('\n')[0],
          text: txt(el, '[data-testid="tweetText"]'),
          time: el.querySelector('time')?.dateTime || '',
          likes: count(txt(el, '[data-testid="like"], [data-testid="unlike"]')) ?? 0,
        })),
      metrics: () => ({}),
    },
  }
  const r = readers[platform]
  for (let i = 0; i < 24 && !document.querySelector(r.ready); i += 1) await sleep(500)
  if (!document.querySelector(r.ready)) return { ok: false, code: 'not_shown', error: '页面没有显示这条帖子，可能要先登录' }

  // X 会把滚出去的内容拿掉，所以边滚边收
  const seen = new Map()
  let quiet = 0
  for (let round = 0; round < 25 && seen.size < limit && quiet < 4; round += 1) {
    const before = seen.size
    for (const c of r.items()) if (c.text && seen.size < limit) seen.set(`${c.author}\n${c.text}\n${c.time}`, c)
    if (r.end?.test(txt(document.querySelector('.comments-container, [data-e2e="comment-list"]')).slice(-200))) break
    quiet = seen.size > before ? 0 : quiet + 1
    const box = r.scroller && document.querySelector(r.scroller)
    if (box) box.scrollTop = box.scrollHeight
    else window.scrollBy(0, innerHeight * 0.9)
    await sleep(900)
  }
  const metrics = r.metrics()
  // 平台说有评论却一条没读到，多半是页面改版了，不能当成「没有评论」
  const missed = seen.size === 0 && metrics.comments !== 0
  return { ok: true, metrics, comments: missed ? null : [...seen.values()] }
}

// ---------- 流程 ----------

export async function readPost(post, { openTab, waitForTab, aborted, progress }) {
  const run = async (tabId, func, arg) => (await chrome.scripting.executeScript({ target: { tabId }, func, args: [arg] }))[0]?.result
  const stop = () => {
    if (aborted()) throw new Error('已取消')
  }

  // 你已经开着这条帖子就直接用
  const open = (await chrome.tabs.query({ url: `${HOSTS[post.platform]}/*` })).find((t) => isPostPage(post, t))
  let tab = open
  if (open) await chrome.tabs.update(open.id, { active: true })
  else {
    const url = directUrl(post)
    tab = await openTab(url || (post.platform === 'douyin' ? `${HOSTS.douyin}/user/self` : `${HOSTS.xhs}/explore`))
    await waitForTab(tab.id)
    if (!url) {
      progress('正在你的主页里找这条帖子…')
      let found = await run(tab.id, findInProfile, post)
      stop()
      if (found?.profile) {
        await chrome.tabs.update(tab.id, { url: found.profile })
        await new Promise((r) => setTimeout(r, 800))
        await waitForTab(tab.id)
        found = await run(tab.id, findInProfile, post)
      }
      stop()
      if (!found?.post || new URL(found.post).origin !== HOSTS[post.platform]) {
        throw new Error('没在主页里找到这条帖子。你在这个平台手动点开它，再回来点一次同步，我就直接读那一页')
      }
      await chrome.tabs.update(tab.id, { url: found.post })
      await new Promise((r) => setTimeout(r, 800))
      await waitForTab(tab.id)
    }
  }
  stop()
  progress('已打开帖子，正在读评论…')
  const res = await run(tab.id, readPostPage, { platform: post.platform, id: post.id, limit: 100 })
  if (!res?.ok) throw new Error(res?.error || '这一页没读到内容')
  const now = await chrome.tabs.get(tab.id)
  if (!open) await chrome.tabs.remove(tab.id).catch(() => {})
  return { ...res, url: String(now.url || '').split('#')[0] }
}
