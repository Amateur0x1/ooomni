// 平台上的一条内容是哪个作品：按标题认。Studio 和 ooomni forecast 共用。
import fs from 'node:fs'
import path from 'node:path'

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function normalizeTitleForMatch(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim()
}

function buildPostTitleMatchers(mediaRoot, projectId) {
  const projectDir = path.join(mediaRoot, projectId)
  const matchers = []
  const seen = new Set()

  const addCandidate = (postId, title) => {
    const norm = normalizeTitleForMatch(title)
    if (!postId || norm.length < 4) return
    const key = `${postId}::${norm}`
    if (seen.has(key)) return
    seen.add(key)
    matchers.push({ postId, norm })
  }

  const schedule = readJson(path.join(projectDir, 'schedule.json'))
  if (Array.isArray(schedule?.items)) {
    for (const it of schedule.items) {
      const postId = it?.postId || it?.id
      if (it?.title && /^[\w-]+$/.test(postId || '') && fs.existsSync(path.join(projectDir, 'posts', postId))) addCandidate(postId, it.title)
    }
  }

  const postsDir = path.join(projectDir, 'posts')
  if (fs.existsSync(postsDir)) {
    for (const d of fs.readdirSync(postsDir, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith('.')) continue
      const cfg = readJson(path.join(postsDir, d.name, 'publish.json'))
      for (const pk of ['xhs', 'douyin', 'bilibili', 'wechat', 'instagram', 'youtube', 'x']) {
        if (cfg?.[pk]?.title) addCandidate(d.name, cfg[pk].title)
      }
      // 没有发布配置的老作品，用稿子的大标题认
      const draft = ['raw/draft.md', 'draft.md'].map((f) => path.join(postsDir, d.name, f)).find((f) => fs.existsSync(f))
      const heading = draft && fs.readFileSync(draft, 'utf8').match(/^#\s+(.+)$/m)?.[1]
      if (heading) addCandidate(d.name, heading.replace(/^M\d+\s*[｜|:：-]\s*/, ''))
    }
  }
  return matchers
}

function matchItemToPostId(item, matchers) {
  const norm = normalizeTitleForMatch(item?.title)
  if (norm.length < 4) return null
  for (const m of matchers) {
    if (norm === m.norm || norm.includes(m.norm) || m.norm.includes(norm)) {
      return m.postId
    }
  }
  return null
}

/** 用法：createPostMatcher(mediaRoot)(账号)(平台上的一条) → 作品编号或 null */
export const createPostMatcher = (mediaRoot) => (projectId) => {
  const matchers = buildPostTitleMatchers(mediaRoot, projectId)
  return (item) => matchItemToPostId(item, matchers)
}
