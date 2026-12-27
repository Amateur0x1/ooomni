// 读当前打开的这条帖子：作者、标题、正文、公开显示的数字、图片。只读网页上已经显示出来的，不发请求、不滚动、不碰 Cookie。
// 平台改版读不到时，改这里的选择器，再打开真实页面对照。

const HOSTS = [
  ['xhs', /(^|\.)(xiaohongshu|rednote)\.com$/], ['douyin', /(^|\.)douyin\.com$/], ['wechat', /^mp\.weixin\.qq\.com$/], ['bilibili', /(^|\.)bilibili\.com$/],
  ['instagram', /(^|\.)instagram\.com$/], ['youtube', /(^|\.)youtube\.com$/], ['x', /(^|\.)(x|twitter)\.com$/],
  ['pinterest', /(^|\.)pinterest\.(com|[a-z]{2}|com?\.[a-z]{2})$/],
]
export function platformOf(url) {
  try {
    const { hostname } = new URL(url)
    return HOSTS.find(([, re]) => re.test(hostname))?.[0] || null
  } catch {
    return null
  }
}

/** 同一条帖子的网址常常带着不同的参数，只留下认得出是哪一条的部分 */
export function pageKey(url) {
  try {
    const u = new URL(url)
    const keep = ['v', 'modal_id', '__biz', 'mid', 'idx', 'sn'].filter((k) => u.searchParams.has(k)).map((k) => `${k}=${u.searchParams.get(k)}`)
    const known = platformOf(url)
    return `${u.hostname}${u.pathname.replace(/\/$/, '')}?${known ? keep.join('&') : u.searchParams}`
  } catch {
    return url
  }
}

/** 读不到就返回 null，调用方按普通网页处理 */
export function readPost(platform) {
  // 注入到网页里执行，不能引用外面的变量
  const count = (raw) => {
    const m = String(raw ?? '').replace(/[,\s]/g, '').match(/(\d+(?:\.\d+)?)([万萬亿億kKmMwWbB]?)/)
    return m ? Math.round(Number(m[1]) * ({ 万: 1e4, 萬: 1e4, w: 1e4, 亿: 1e8, 億: 1e8, k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()] || 1)) : null
  }
  const seen = (el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight
  }
  const one = (sel, root = document) => root.querySelector(sel)
  const txt = (sel, root = document) => {
    for (const el of root.querySelectorAll(sel)) {
      const t = (el.innerText ?? el.textContent ?? '').trim()
      if (t) return t
    }
    return ''
  }
  const pics = (sel, root = document) => [
    ...new Set([...root.querySelectorAll(sel)].map((i) => i.dataset?.src || i.currentSrc || i.src).filter((u) => /^https?:/.test(u || ''))),
  ]
  const path = location.pathname

  const readers = {
    xhs() {
      const root = one('#noteContainer, .note-container')
      if (!root) return null
      const n = (name) => count(txt(`.engage-bar .${name} .count, .interact-container .${name} .count`, root))
      return {
        title: txt('#detail-title', root),
        text: txt('#detail-desc', root),
        author: txt('.author-container .username, .author-wrapper .username, .author .name', root),
        date: txt('.bottom-container .date', root),
        images: pics('.swiper-slide:not(.swiper-slide-duplicate) img', root),
        stats: { likes: n('like-wrapper'), collects: n('collect-wrapper'), comments: n('chat-wrapper') },
      }
    },
    douyin() {
      // 推荐流里同时有好几条，只读正在看的那条
      const root = one('[data-e2e="feed-active-video"]') || one('[data-e2e="video-detail"]') || (/\/(video|note)\/\d+/.test(path) ? document : null)
      if (!root) return null
      const n = (name) => count(txt(`[data-e2e="${name}"]`, root))
      return {
        text: txt('[data-e2e="detail-video-info"] h1, [data-e2e="video-desc"], h1', root),
        author: txt('[data-e2e="feed-video-nickname"], [data-e2e="user-info"] a[href*="/user/"]', root).replace(/^@/, ''),
        date: txt('[data-e2e="detail-video-publish-time"]', root).replace(/^发布时间[:：]\s*/, ''),
        stats: { likes: n('video-player-digg'), comments: n('feed-comment-icon'), collects: n('video-player-collect'), shares: n('video-player-share') },
      }
    },
    bilibili() {
      if (!/\/video\/BV/i.test(path) || !one('.video-info-title, h1.video-title')) return null
      const n = (sel) => count(txt(sel))
      return {
        title: txt('h1.video-title, .video-info-title h1'),
        text: txt('.basic-desc-info, .desc-info-text').replace(/^-$/, ''),
        author: txt('.up-info-container .up-name, .up-detail .up-name, .membersinfo-upcard .staff-name'),
        date: txt('.pubdate-ip-text, .pubdate-text'),
        stats: {
          views: n('.view-text'), likes: n('.video-like-info'), coins: n('.video-coin-info'), collects: n('.video-fav-info'),
          shares: n('.video-share-info-text, .video-share-info'), danmaku: n('.dm-text'), // 评论区包在自定义元素里
          comments: count(one('bili-comments')?.shadowRoot?.querySelector('bili-comments-header-renderer')?.shadowRoot?.querySelector('#count')?.textContent ?? txt('.reply-header .total-reply')),
        },
      }
    },
    youtube() {
      if (path.startsWith('/shorts/')) {
        const root = [...document.querySelectorAll('ytd-reel-video-renderer')].find(seen)
        if (!root) return null
        return {
          title: txt('yt-shorts-video-title-view-model, h2', root),
          author: txt('yt-reel-channel-bar-view-model a, .ytReelChannelBarViewModelChannelName', root).replace(/^@/, ''),
          stats: { likes: count(txt('like-button-view-model', root)), comments: count(txt('#comments-button, button[aria-label*="omment"]', root)) },
        }
      }
      const root = one('ytd-watch-metadata')
      if (path !== '/watch' || !root) return null
      const info = (one('ytd-watch-info-text #info, #info-container #info', root)?.innerText || '').trim()
      let desc = txt('#description-inline-expander, #description', root)
      if (info && desc.startsWith(info)) desc = desc.slice(info.length).trim()
      desc = desc.replace(/\s*(?:\.{3}more|Show more|更多|展开)\s*$/i, '').trim()
      return {
        title: txt('h1', root),
        text: desc,
        author: txt('ytd-channel-name a, ytd-channel-name', root),
        date: info.split(/\s{2,}|\n/)[1] || '',
        stats: { views: count(info), likes: count(txt('like-button-view-model', root)), comments: count(txt('ytd-comments-header-renderer #count')) },
      }
    },
    instagram() {
      const id = path.match(/\/(?:p|reel|reels|tv)\/([\w-]+)/)?.[1]
      if (!id) return null
      const meta = (p) => one(`meta[property="${p}"]`)?.content || ''
      // 站内跳转后，网页头部可能还是上一条帖子的
      const fresh = meta('og:url').includes(id)
      const d = fresh ? meta('og:description') : ''
      const root = one('div[role="dialog"] article') || one('main article') || one('main')
      const said = d.match(/[:：]\s*["“]([\s\S]*)["”]\.?\s*$/)?.[1] || ''
      return {
        text: said || txt('h1', root),
        author: (fresh && d.match(/-\s*([\w.]+)\s/)?.[1]) || txt('header a[href^="/"]', root),
        date: one('time[datetime]', root)?.dateTime?.slice(0, 10) || '',
        images: pics('ul li img, div[role="button"] img', root).filter((u) => !/s150x150/.test(u)),
        stats: {
          likes: count(d.match(/([\d.,]+[KMkm万]?)\s*(?:likes?|次赞|赞)/)?.[1] ?? null),
          comments: count(d.match(/([\d.,]+[KMkm万]?)\s*(?:comments?|条评论|则评论)/)?.[1] ?? null),
        },
      }
    },
    x() {
      const id = path.match(/\/status\/(\d+)/)?.[1]
      const handle = path.match(/^\/([^/]+)\/status\//)?.[1]
      const articles = [...document.querySelectorAll('article[data-testid="tweet"], article')]
      const root =
        id &&
        articles.find((a) =>
          one(`a[href*="/status/${id}"] time, a[href*="/status/${id}/analytics"], a[href$="/status/${id}"]`, a),
        )
      if (!root) return null

      // X 改版移除了 data-testid，同时支持旧版 data-testid、新版普通帖/引用帖与 X Article 长文
      const own = (el) => el && el.closest('article') === root
      const articleH1 = [...root.querySelectorAll('h1')].find(own)
      let title = ''
      let text = ''
      if (articleH1) {
        title = (articleH1.innerText || '').trim()
        const rawArticle = (articleH1.parentElement?.innerText || '').trim()
        text = rawArticle.startsWith(title) ? rawArticle.slice(title.length).trim() : rawArticle
      } else {
        const mainText =
          txt('[data-testid="tweetText"]', root) ||
          [...root.querySelectorAll('div[lang]')]
            .filter(own)
            .map((el) => (el.innerText || '').trim())
            .filter(Boolean)
            .join('\n\n')
        const quoted = [...root.querySelectorAll('article')]
          .filter((a) => a !== root)
          .map((a) => (a.innerText || '').trim())
          .filter(Boolean)
          .join('\n\n')
        text = [mainText, quoted ? `引用：\n${quoted}` : ''].filter(Boolean).join('\n\n')
      }

      const authorFromHandle =
        handle &&
        [...root.querySelectorAll(`a[href="/${handle}"], a[href="/${handle.toLowerCase()}"]`)]
          .filter(own)
          .map((a) => (a.innerText || '').trim())
          .find((t) => t && !t.startsWith('@'))
      const author = txt('[data-testid="User-Name"]', root).split('\n')[0] || authorFromHandle || (handle ? `@${handle}` : '')
      const date = one('time', root)?.dateTime?.slice(0, 10) || txt(`a[href$="/status/${id}"]`, root)
      const images = [
        ...new Set([
          ...pics('[data-testid="tweetPhoto"] img', root),
          ...pics('img[src*="pbs.twimg.com/media/"]', root),
        ]),
      ]

      const n = (name) => count(txt(`[data-testid="${name}"]`, root))
      const groups = [...root.querySelectorAll('[role="group"][aria-label]')].filter(own)
      const statLabel = (groups.find((g) => /views?|观看|查看/i.test(g.getAttribute('aria-label') || '')) || groups[groups.length - 1])?.getAttribute('aria-label') || ''
      const fromLabel = (re) => count(statLabel.match(re)?.[1] ?? null)
      const stats = {
        views: count(txt('a[href$="/analytics"]', root)) ?? fromLabel(/([\d.,]+[kKmMwW万亿]?)\s*(?:views?|次观看|次查看|观看)/i),
        likes: n('like') ?? n('unlike') ?? fromLabel(/([\d.,]+[kKmMwW万亿]?)\s*(?:likes?|个喜欢|喜欢|赞)/i),
        comments: n('reply') ?? fromLabel(/([\d.,]+[kKmMwW万亿]?)\s*(?:repl(?:y|ies)|条回复|回复)/i),
        shares: n('retweet') ?? n('unretweet') ?? fromLabel(/([\d.,]+[kKmMwW万亿]?)\s*(?:reposts?|retweets?|次转帖|转帖|转发)/i),
        collects: n('bookmark') ?? n('removeBookmark') ?? fromLabel(/([\d.,]+[kKmMwW万亿]?)\s*(?:bookmarks?|个书签|书签|收藏)/i),
      }
      return { title, text, author, date, images, stats }
    },
    pinterest() {
      // 头像也在 pinimg.com 上，尺寸段是 30x30、75x75_RS 这种小方块
      const isPin = (i) => /pinimg\.com\//.test(i.srcset || i.src) && !/\/\d{2,3}x\d{2,3}(_RS)?\//.test(i.src)
      // srcset 里最大的一档通常就是原图
      const biggest = (i) => {
        const all = (i.srcset || '').split(',').map((s) => s.trim().split(/\s+/)).filter(([u]) => /^https?:/.test(u || ''))
        all.sort((a, b) => (parseFloat(b[1]) || 1) - (parseFloat(a[1]) || 1))
        return all[0]?.[0] || i.currentSrc || i.src
      }
      const area = (el) => {
        const r = el.getBoundingClientRect()
        return r.width * r.height
      }
      const uniq = (list) => [...new Map(list.map((i) => [biggest(i).split('/').pop(), biggest(i)])).values()]
      const id = path.match(/\/pin\/(?:[^/]*--)?(\d+)/)?.[1]
      const onScreen = [...document.images].filter((i) => isPin(i) && seen(i))
      // 搜索页、图板、首页：列出看得到的图，由人来挑
      if (!id) return onScreen.length ? { title: document.title.replace(/^\(\d+\+?\)\s*/, ''), images: uniq(onScreen), list: true } : null
      const root = one('[data-test-id="closeup-container"], [data-test-id="CloseupMainPin"], [data-test-id="closeup-body"]')
      const frame = one('[data-test-id="visual-content-container"], [data-test-id="closeup-body-image-container"], [data-test-id="pin-closeup-image"], [data-test-id="closeup-image"]', root || document)
      const inFrame = frame ? [...frame.querySelectorAll('img')].filter(isPin) : []
      const main = inFrame.length ? inFrame : onScreen.sort((a, b) => area(b) - area(a)).slice(0, 1)
      if (!main.length && !root) return null
      const meta = (p) => (one('meta[property="og:url"]')?.content.includes(id) ? one(`meta[property="${p}"]`)?.content || '' : '')
      return {
        title: txt('[data-test-id="pinTitle"], [data-test-id="closeup-title"], h1', root || document) || meta('og:title') || main[0]?.alt || '',
        text: txt('[data-test-id="truncated-description"], [data-test-id="closeup-description"], [data-test-id="main-pin-description-text"]', root || document) || meta('og:description') || main[0]?.alt || '',
        author: txt('[data-test-id="creator-profile-name"], [data-test-id="official-user-attribution"] a, [data-test-id="closeup-creator"] a', root || document),
        images: uniq(main),
        stats: { likes: count(txt('[data-test-id="reactions-count"], [data-test-id="reactions-count-button"]', root || document)) },
      }
    },
    wechat() {
      if (!one('#js_content')) return null
      return {
        title: txt('#activity-name'),
        text: txt('#js_content'),
        author: txt('#js_name'),
        date: txt('#publish_time'),
        images: pics('#js_content img'),
        stats: { views: count(txt('#readNum3, #js_read_area3')), likes: count(txt('#like3, #js_like_num')) },
      }
    },
  }
  let post = null
  try {
    post = readers[platform]?.()
  } catch {
    // 改版了就当没读到，还能按普通网页收
  }
  if (!post) return null
  const stats = Object.fromEntries(Object.entries(post.stats || {}).filter(([, v]) => v != null))
  const text = (post.text || '').slice(0, 20000)
  const firstLine = text.split('\n').find((l) => l.trim())?.trim() || ''
  return { title: (post.title || firstLine).slice(0, 120), text, author: (post.author || '').slice(0, 60), date: (post.date || '').slice(0, 40), images: (post.images || []).slice(0, 30), stats, list: Boolean(post.list) }
}
