// 标题和封面：候选标题在 raw/titles.txt，封面在 raw/cover/，选中的写进各平台的发布配置
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const PLATFORMS = ['xhs', 'douyin', 'wechat', 'bilibili', 'instagram', 'youtube', 'x']
const LANDSCAPE = ['douyin', 'bilibili'] // 这两个平台还有一张横版封面
const COVER_DIRS = ['raw/cover', 'raw/covers', 'raw/封面']
const TITLES = 'raw/titles.txt'
const NOTES = 'raw/cover-notes.json'
const IMAGE = /\.(png|jpe?g|webp)$/i
const COVER_NAME = /封面|cover/i
const HEAD = '一行一个标题，下面可以跟「# 理由：」和「# 改：」'

const flat = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
const plainName = (s) => typeof s === 'string' && s && !s.startsWith('.') && !/[\\/]/.test(s)

export function parseTitles(source) {
  const items = []
  for (const raw of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim()
    const [, kind, text] = line.match(/^#\s*(理由|改)[：:]\s*(.*)$/) || []
    if (kind) {
      if (items.length) items.at(-1)[kind === '改' ? 'note' : 'why'] = text
    } else if (line && !line.startsWith('#')) items.push({ text: line, why: '', note: '' })
  }
  return items
}

export function formatTitles(items) {
  const out = [`# ${HEAD}`]
  for (const i of items) {
    const text = flat(i.text)
    if (!text) continue
    if (text.startsWith('#')) throw new Error('标题不能用 # 开头')
    out.push('', text)
    if (flat(i.why)) out.push(`# 理由：${flat(i.why)}`)
    if (flat(i.note)) out.push(`# 改：${flat(i.note)}`)
  }
  return `${out.join('\n')}\n`
}

/** loadConfig(postDir) 和 saveConfig(postDir, config) 是发布配置那一套 */
export function createCover({ mediaRoot, loadConfig, saveConfig }) {
  const open = (projectId, postId) => {
    const dir = [projectId, postId].every(plainName) && path.join(mediaRoot, projectId, 'posts', postId)
    if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error('没有这条作品')
    return dir
  }
  const text = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '')
  const version = (source) => crypto.createHash('sha1').update(source).digest('hex').slice(0, 12)
  const write = (file, data) => {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(`${file}.tmp`, data)
    fs.renameSync(`${file}.tmp`, file)
  }
  const readNotes = (dir) => {
    try {
      return JSON.parse(text(path.join(dir, NOTES)) || '{}')
    } catch {
      return {}
    }
  }
  const images = (dir, sub) => {
    const full = path.join(dir, sub)
    if (!fs.statSync(full, { throwIfNoEntry: false })?.isDirectory()) return []
    return fs.readdirSync(full, { withFileTypes: true })
      .filter((d) => d.isFile() && !d.name.startsWith('.') && IMAGE.test(d.name))
      .map((d) => {
        const { size, mtimeMs } = fs.statSync(path.join(full, d.name))
        return { path: `${sub}/${d.name}`, name: d.name, size, mtimeMs }
      })
  }
  const urlOf = (projectId, postId, file) => `/media/${[projectId, 'posts', postId, ...file.split('/')].map(encodeURIComponent).join('/')}`
  const same = (a, b) => fs.readFileSync(a).equals(fs.readFileSync(b))

  // 工程里的封面，加上平台文件夹里的；内容一样的只列一次，copies 记着它的每一份
  function covers(dir) {
    const drafts = COVER_DIRS.flatMap((sub) => {
      const all = images(dir, sub)
      const named = all.filter((f) => COVER_NAME.test(f.name))
      return named.length ? named : all // 有叫「封面」的就只要它们，别的是做封面用的素材
    })
    const list = []
    for (const f of [...drafts, ...PLATFORMS.flatMap((p) => images(dir, p).filter((f) => COVER_NAME.test(f.name)))]) {
      const twin = list.find((o) => o.size === f.size && same(path.join(dir, o.path), path.join(dir, f.path)))
      if (twin) twin.copies.push(f.path)
      else list.push({ ...f, copies: [f.path] })
    }
    return list
  }

  function read({ projectId, postId }) {
    const dir = open(projectId, postId)
    const source = text(path.join(dir, TITLES))
    const items = parseTitles(source)
    const notes = readNotes(dir)
    const list = covers(dir).map(({ path: file, name, size, mtimeMs, copies }) => ({
      path: file, name, size, note: notes[file] || '',
      url: `${urlOf(projectId, postId, file)}?v=${Math.round(mtimeMs)}`,
      copies: copies.map((c) => urlOf(projectId, postId, c)),
    }))
    return { titles: { items, version: version(source) }, covers: list, config: loadConfig(dir), ask: askFor(postId, items, list) }
  }

  function askFor(postId, items, list) {
    const titles = items.filter((i) => i.note)
    const pictures = list.filter((c) => c.note)
    const rules = `标题写在 ${TITLES}：一行一个，下一行可以写「# 理由：」。我写的「# 改：」改完就删掉那一行。小红书标题最多 20 字。\n封面放在 raw/cover/，名字写成「封面-3x4.png」这样，带上比例。改之前先留一份旧的。`
    if (!titles.length && !pictures.length)
      return `帮作品 ${postId} 想标题和封面。先读稿子，再看我以前哪些作品播放高（ooomni data posts --sort views）。\n给 3 到 5 个标题，每个写一句理由；封面先跟我说想法，我同意了再做。\n\n${rules}`
    return [
      `作品 ${postId} 的标题和封面，按我写的改：`,
      ...titles.map((i) => `- 标题「${i.text}」：${i.note}`),
      ...pictures.map((c) => `- 封面 ${c.path}：${c.note}`),
      '', rules, ...(pictures.length ? [`封面改好后，把 ${NOTES} 里对应的那条删掉。`] : []),
    ].join('\n')
  }

  function saveTitles(dir, items, from) {
    const file = path.join(dir, TITLES)
    if (from !== version(text(file))) throw new Error('标题刚被改过，已经换成最新的，请再改一次')
    write(file, formatTitles(items))
  }

  function saveNote(dir, file, note) {
    if (!covers(dir).some((c) => c.path === file)) throw new Error('没有这张封面')
    const notes = readNotes(dir)
    if (flat(note)) notes[file] = flat(note)
    else delete notes[file]
    write(path.join(dir, NOTES), `${JSON.stringify(notes, null, 2)}\n`)
  }

  // 封面放进平台自己的文件夹；同名但内容不同的旧封面留着，新的换个名字
  function place(dir, file, platform) {
    const cover = covers(dir).find((c) => c.path === file)
    if (!cover) throw new Error('没有这张封面')
    const here = cover.copies.find((c) => c.startsWith(`${platform}/`))
    if (here) return here
    const { name, ext } = path.parse(cover.name)
    let to = `${platform}/${cover.name}`
    for (let n = 2; fs.existsSync(path.join(dir, to)); n++) to = `${platform}/${name}-${n}${ext}`
    fs.mkdirSync(path.join(dir, platform), { recursive: true })
    fs.copyFileSync(path.join(dir, file), path.join(dir, to), fs.constants.COPYFILE_EXCL)
    return to
  }

  function use({ projectId, postId }, dir, { platform, title, cover, landscape }) {
    if (!PLATFORMS.includes(platform)) throw new Error('没有这个平台')
    if (landscape && !LANDSCAPE.includes(platform)) throw new Error('这个平台没有横版封面')
    const change = cover ? { [landscape ? 'coverUrlLandscape' : 'coverUrl']: urlOf(projectId, postId, place(dir, cover, platform)) } : { title: flat(title) }
    if (!cover && !change.title) throw new Error('标题是空的')
    const config = loadConfig(dir)
    saveConfig(dir, { ...config, [platform]: { ...config[platform], ...change } })
  }

  /**
   * { items, version } 存标题；{ cover, note } 给封面写要改什么；{ use: { platform, title } } 或 { use: { platform, cover, landscape? } } 用到一个平台
   * @param {Record<string, any>} body
   */
  function save({ projectId, postId, ...b }) {
    const dir = open(projectId, postId)
    if (Array.isArray(b.items)) saveTitles(dir, b.items, b.version)
    else if (b.use) use({ projectId, postId }, dir, b.use)
    else saveNote(dir, b.cover, b.note)
    return read({ projectId, postId })
  }

  function handle(req, res, pathname, query) {
    if (pathname !== '/api/cover' || !['GET', 'POST'].includes(req.method)) return false
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      let status = 200
      let data
      try {
        data = req.method === 'GET' ? read(Object.fromEntries(query)) : save(JSON.parse(body || '{}'))
      } catch (err) {
        status = 400
        data = { error: String(err?.message || err) }
      }
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    })
    return true
  }

  return { read, save, handle }
}
