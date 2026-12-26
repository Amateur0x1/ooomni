// 账号资料：media/<账号>/account.json（名字、简介、定位、给谁看、属于哪个项目）和头像。
// 换头像只加新文件，不删旧的；用哪张记在 account.json 的 avatar 里。
import fs from 'node:fs'
import path from 'node:path'

const MAX_AVATAR = 5 * 1024 * 1024
const FIELDS = { name: 40, bio: 200, positioning: 500, audience: 300 }

/** 看文件内容认图片，不信后缀和 Content-Type */
export function imageExt(buf) {
  if (buf.length < 16) return null
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg'
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  return null
}

export function createAccounts({ mediaRoot, fetchImage = fetch }) {
  const dirOf = (id) => {
    const dir = path.join(mediaRoot, String(id || ''))
    if (!/^[\w-]+$/.test(String(id || '')) || !fs.existsSync(dir)) throw new Error('账号不存在')
    return dir
  }
  const load = (dir) => {
    const file = path.join(dir, 'account.json')
    // 读坏了就报错停下，不能拿空内容盖掉
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  }
  const store = (dir, info) => {
    const file = path.join(dir, 'account.json')
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(info, null, 2) + '\n', 'utf8')
    fs.renameSync(`${file}.tmp`, file)
  }

  function read(id) {
    const dir = path.join(mediaRoot, id)
    let info = {}
    try {
      info = load(dir)
    } catch {
      // 显示时忽略坏文件，保存时才报错
    }
    const avatar = [info.avatar, 'avatar.png', 'avatar.jpg', 'avatar.jpeg', 'avatar.webp'].find(
      (f) => typeof f === 'string' && /^avatar[\w-]*\.(png|jpe?g|webp)$/.test(f) && fs.existsSync(path.join(dir, f)),
    )
    const str = (k) => String(info[k] || '').trim()
    return {
      name: str('name'),
      project: /^[\w-]+$/.test(info.project || '') ? info.project : id,
      avatarUrl: avatar ? `/media/${encodeURIComponent(id)}/${avatar}` : null,
      profile: { bio: str('bio'), positioning: str('positioning'), audience: str('audience') },
    }
  }

  function create({ id, name }) {
    const key = String(id || '').trim()
    const title = String(name || '').replace(/\s+/g, ' ').trim().slice(0, FIELDS.name)
    if (!/^[A-Za-z0-9][\w-]{0,39}$/.test(key)) throw new Error('账号的英文名只能用字母、数字、- 和 _')
    if (!title) throw new Error('名字不能空着')
    fs.mkdirSync(mediaRoot, { recursive: true })
    if (fs.readdirSync(mediaRoot).some((n) => n.toLowerCase() === key.toLowerCase())) throw new Error(`已经有「${key}」了`)
    fs.mkdirSync(path.join(mediaRoot, key))
    store(path.join(mediaRoot, key), { name: title })
    return key
  }

  function update(id, body) {
    const dir = dirOf(id)
    const info = load(dir)
    for (const [key, max] of Object.entries(FIELDS)) {
      if (typeof body[key] !== 'string') continue
      const value = body[key].trim().slice(0, max)
      if (key === 'name' && !value) throw new Error('名字不能空着')
      if (value) info[key] = value
      else delete info[key]
    }
    if (typeof body.project === 'string') {
      if (!/^[\w-]+$/.test(body.project)) throw new Error('项目不对')
      if (body.project === id) delete info.project
      else info.project = body.project
    }
    store(dir, info)
  }

  function saveAvatar(id, buf) {
    const dir = dirOf(id)
    if (buf.length > MAX_AVATAR) throw new Error('图片太大，最多 5 MB')
    const ext = imageExt(buf)
    if (!ext) throw new Error('只支持 PNG、JPG 和 WebP 图片')
    const info = load(dir)
    let name = `avatar-${Date.now()}.${ext}`
    while (fs.existsSync(path.join(dir, name))) name = name.replace('.', '_.')
    fs.writeFileSync(path.join(dir, name), buf)
    store(dir, { ...info, avatar: name })
  }

  /** 用已绑定平台上的头像。地址来自绑定记录，不接受请求里传来的网址。 */
  async function avatarFromPlatform(id, platform) {
    const bound = load(dirOf(id)).platforms || {}
    const url = Object.hasOwn(bound, platform) ? bound[platform]?.avatarUrl : ''
    if (!url) throw new Error('这个平台没有读到头像，先同步一次')
    const target = new URL(url)
    if (target.protocol === 'http:') target.protocol = 'https:'
    if (target.protocol !== 'https:') throw new Error('头像地址不对')
    const res = await fetchImage(target.href, { signal: AbortSignal.timeout(15000) })
    if (!res.ok) throw new Error(`平台没有给图片（${res.status}），重新同步一次再试`)
    if (Number(res.headers.get('content-length')) > MAX_AVATAR) throw new Error('图片太大')
    saveAvatar(id, Buffer.from(await res.arrayBuffer()))
  }

  /** 返回 true 表示已经处理了这个请求 */
  function handle(req, res, pathname, params) {
    if (req.method !== 'POST' || !['/api/account', '/api/account/new', '/api/account/avatar', '/api/account/avatar-from'].includes(pathname)) return false
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size <= MAX_AVATAR) chunks.push(c)
    })
    req.on('end', async () => {
      let code = 200
      let data = { ok: true }
      try {
        if (size > MAX_AVATAR) throw new Error('图片太大，最多 5 MB')
        const buf = Buffer.concat(chunks)
        if (pathname === '/api/account/avatar') saveAvatar(params.get('projectId'), buf)
        else {
          const body = JSON.parse(buf.toString('utf8') || '{}')
          if (pathname === '/api/account/new') data = { id: create(body) }
          else if (pathname === '/api/account') update(body.projectId, body)
          else await avatarFromPlatform(body.projectId, body.platform)
        }
      } catch (err) {
        code = 400
        data = { error: String(err?.message || err) }
      }
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    })
    return true
  }

  return { read, create, update, saveAvatar, avatarFromPlatform, handle }
}
