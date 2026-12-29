// 作品素材：只给这一条作品用的图、视频、声音，放在作品文件夹的 assets/ 里。
// 能反复用的不放这里，进公共素材或账号素材。说明记在 assets/notes.json：{ "文件名": "从哪来、用在哪" }
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { pipeline } from 'node:stream/promises'

const DIR = 'assets'
const NOTES = 'notes.json'
const KINDS = {
  image: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'],
  video: ['.mp4', '.mov', '.webm', '.m4v'],
  audio: ['.mp3', '.wav', '.m4a', '.ogg'],
}
const kindOf = (name) => Object.keys(KINDS).find((k) => KINDS[k].includes(path.extname(name).toLowerCase()))
const plainName = (s) => typeof s === 'string' && s !== '' && !s.startsWith('.') && !/[\\/\0]/.test(s)

/** 一条作品自己的素材，按名字排；没有文件夹就是空的 */
export function readPostAssets(postDir) {
  const dir = path.join(postDir, DIR)
  // 链接不跟，免得走到作品外面去
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return []
  const notes = readNotes(dir)
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && plainName(d.name) && kindOf(d.name))
    .map((d) => {
      const { size, mtimeMs } = fs.statSync(path.join(dir, d.name))
      return { name: d.name, path: `${DIR}/${d.name}`, kind: kindOf(d.name), size, mtimeMs, note: typeof notes[d.name] === 'string' ? notes[d.name] : '' }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'zh', { numeric: true }))
}

function readNotes(dir) {
  const file = path.join(dir, NOTES)
  if (!fs.existsSync(file)) return {}
  try {
    const notes = JSON.parse(fs.readFileSync(file, 'utf8'))
    return notes && typeof notes === 'object' && !Array.isArray(notes) ? notes : {}
  } catch {
    return {}
  }
}

export function createPostAssets({ mediaRoot }) {
  const open = (projectId, postId) => {
    const dir = [projectId, postId].every(plainName) && path.join(mediaRoot, projectId, 'posts', postId)
    if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error('没有这条作品')
    return dir
  }
  const folder = (postDir) => {
    const dir = path.join(postDir, DIR)
    fs.mkdirSync(dir, { recursive: true })
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('assets 是一个链接，换成普通文件夹再试')
    return dir
  }

  function read({ projectId, postId }) {
    const url = (name) => `/media/${[projectId, 'posts', postId, DIR, name].map(encodeURIComponent).join('/')}`
    return { items: readPostAssets(open(projectId, postId)).map(({ mtimeMs, ...a }) => ({ ...a, url: `${url(a.name)}?v=${Math.round(mtimeMs)}` })) }
  }

  function saveNote({ projectId, postId, name, note }) {
    const postDir = open(projectId, postId)
    if (!readPostAssets(postDir).some((a) => a.name === name)) throw new Error('没有这个素材')
    const dir = folder(postDir)
    const file = path.join(dir, NOTES)
    const notes = readNotes(dir)
    // 文件坏了就别写，免得把别的说明冲掉
    if (fs.existsSync(file) && !Object.keys(notes).length && !/^\s*(\{\s*\})?\s*$/.test(fs.readFileSync(file, 'utf8'))) throw new Error('assets/notes.json 格式不对，先修好它')
    const text = String(note ?? '').replace(/\s+/g, ' ').trim()
    if (text) notes[name] = text
    else delete notes[name]
    fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(notes, null, 2)}\n`)
    fs.renameSync(`${file}.tmp`, file)
    return read({ projectId, postId })
  }

  /** 存一个文件；同名的不盖，新的换个名字 */
  async function add({ projectId, postId, name }, stream) {
    const postDir = open(projectId, postId)
    if (!plainName(name)) throw new Error('文件名不对')
    if (!kindOf(name)) throw new Error('只能放图片、视频、声音')
    const dir = folder(postDir)
    const tmp = path.join(dir, `.${randomUUID()}.tmp`)
    try {
      await pipeline(stream, fs.createWriteStream(tmp, { flags: 'wx' }))
      if (!fs.statSync(tmp).size) throw new Error('文件是空的')
      const { name: base, ext } = path.parse(name)
      for (let n = 1; ; n++) {
        try {
          fs.copyFileSync(tmp, path.join(dir, n === 1 ? name : `${base}-${n}${ext}`), fs.constants.COPYFILE_EXCL)
          break
        } catch (err) {
          if (err.code !== 'EEXIST') throw err
        }
      }
    } finally {
      fs.rmSync(tmp, { force: true })
    }
    return read({ projectId, postId })
  }

  /** GET 列出来；POST ?name= 传文件（内容就是文件本身）；POST { name, note } 写说明 */
  function handle(req, res, pathname, query) {
    if (pathname !== '/api/post-assets' || !['GET', 'POST'].includes(req.method)) return false
    const at = Object.fromEntries(query)
    const json = async () => {
      let body = ''
      req.setEncoding('utf8')
      for await (const c of req) body += c
      return JSON.parse(body || '{}')
    }
    const run = async () => (req.method === 'GET' ? read(at) : at.name ? add(at, req) : saveNote(await json()))
    run().then(
      (data) => [200, data],
      (err) => [400, { error: String(err?.message || err) }],
    ).then(([status, data]) => {
      if (res.destroyed) return
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    })
    return true
  }

  return { read, saveNote, add, handle }
}
