// 创作专区：一条作品里不属于任何平台的文件，一次读一个文件夹。
// 最外层把 raw/ 里的东西和作品文件夹里的其他东西（成片、分镜、draft.md…）放在一起。
import fs from 'node:fs'
import path from 'node:path'

const PLATFORM_DIRS = ['xhs', 'douyin', 'wechat', 'bilibili', 'instagram', 'youtube', 'x']
const KINDS = {
  video: ['.mp4', '.mov', '.webm', '.m4v'],
  image: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'],
  audio: ['.mp3', '.wav', '.m4a', '.ogg'],
  text: ['.md', '.txt'],
  code: ['.js', '.mjs', '.ts', '.tsx', '.py', '.sh', '.json', '.html', '.css', '.swift', '.log', '.csv', '.srt', '.yaml', '.yml', '.toml'],
}
const kindOf = (name) => {
  const ext = path.extname(name).toLowerCase()
  return Object.keys(KINDS).find((k) => KINDS[k].includes(ext)) || 'other'
}
const hidden = (name) => name.startsWith('.') || name === 'node_modules' || name === '__pycache__'
const byName = (a, b) => a.name.localeCompare(b.name, 'zh', { numeric: true })

// 链接一律跳过，免得走到作品外面去
const children = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => !hidden(d.name) && (d.isDirectory() || d.isFile()))
  } catch {
    return []
  }
}

/** 最外层有哪些东西，路径都从作品文件夹算起 */
function top(postDir) {
  const at = (rel) => (d) => ({ rel: rel + d.name, name: d.name, isDir: d.isDirectory() })
  return [
    ...children(path.join(postDir, 'raw')).map(at('raw/')),
    ...children(postDir)
      .filter((d) => d.name !== 'raw' && d.name !== 'publish.json' && !PLATFORM_DIRS.includes(d.name))
      .map(at('')),
  ]
}

export const countWorkFiles = (postDir) => top(postDir).length

export function createWorkFiles({ mediaRoot }) {
  function postDirOf(projectId, postId) {
    const ok = [projectId, postId].every((s) => typeof s === 'string' && s && !s.startsWith('.') && !/[\\/]/.test(s))
    const dir = ok && path.join(mediaRoot, projectId, 'posts', postId)
    if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error('没有这条作品')
    return dir
  }

  return function list({ projectId, postId, dir = '' }) {
    const postDir = postDirOf(projectId, postId)
    const parts = dir ? dir.split('/') : []
    const full = path.join(postDir, ...parts)
    if (parts.some((p) => !p || p.includes('\\') || hidden(p)) || PLATFORM_DIRS.includes(parts[0])) throw new Error('没有这个文件夹')
    if (dir) {
      const real = fs.statSync(full, { throwIfNoEntry: false })?.isDirectory() && fs.realpathSync(full)
      if (!real || path.relative(fs.realpathSync(postDir), real) !== path.join(...parts)) throw new Error('没有这个文件夹')
    }
    const url = (rel) => `/media/${[projectId, 'posts', postId, ...rel.split('/')].map(encodeURIComponent).join('/')}`
    const items = dir && dir !== 'raw' ? children(full).map((d) => ({ rel: `${dir}/${d.name}`, name: d.name, isDir: d.isDirectory() })) : top(postDir)

    // 文件夹的封面：里面的头几张图；没有图就用视频画面，再没有就到下一层找图
    const thumbs = (rel) => {
      const inside = children(path.join(postDir, rel)).sort(byName)
      const images = (list, base) => list.filter((d) => d.isFile() && kindOf(d.name) === 'image').slice(0, 3).map((d) => url(`${base}/${d.name}`))
      const own = images(inside, rel)
      if (own.length) return { count: inside.length, thumbs: own }
      const clip = inside.find((d) => d.isFile() && kindOf(d.name) === 'video')
      if (clip) return { count: inside.length, thumbs: [], clip: url(`${rel}/${clip.name}`) }
      for (const d of inside.filter((x) => x.isDirectory()).slice(0, 8)) {
        const found = images(children(path.join(postDir, rel, d.name)).sort(byName), `${rel}/${d.name}`)
        if (found.length) return { count: inside.length, thumbs: found }
      }
      return { count: inside.length, thumbs: [] }
    }

    const folders = []
    const files = []
    for (const i of items.sort(byName)) {
      if (i.isDir) {
        folders.push({ name: i.name, path: i.rel, ...thumbs(i.rel) })
        continue
      }
      const stat = fs.statSync(path.join(postDir, i.rel), { throwIfNoEntry: false })
      if (stat) files.push({ name: i.name, path: i.rel, kind: kindOf(i.name), size: stat.size, mtimeMs: stat.mtimeMs, url: url(i.rel) })
    }
    return { dir: dir === 'raw' ? '' : dir, folders, files }
  }
}
