// 账号的调研报告（media/<账号>/research/ 里的 .md），和参考属于哪些账号（references/market/<条目>/meta.json 的 projects）。
import fs from 'node:fs'
import path from 'node:path'

const MAX_REPORTS = 200
const ID = /^[\w-]+$/

function walk(dir, rel = '', depth = 0, out = []) {
  let entries = []
  try {
    entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true })
  } catch {
    return out // 还没有调研
  }
  for (const e of entries) {
    if (e.name.startsWith('.') || out.length >= MAX_REPORTS) continue
    const p = rel ? `${rel}/${e.name}` : e.name
    if (e.isDirectory()) depth < 2 && walk(dir, p, depth + 1, out)
    else if (e.isFile() && e.name.endsWith('.md')) out.push(p)
  }
  return out
}

/** 每份报告的标题、日期和开头一句；正文等点开再读 */
export function listReports(mediaRoot, id) {
  const dir = path.join(mediaRoot, id, 'research')
  return walk(dir)
    .map((file) => {
      const full = path.join(dir, file)
      const text = fs.readFileSync(full, 'utf8')
      const title = text.match(/^#\s+(.+)$/m)?.[1].trim() || path.basename(file, '.md')
      const date = file.match(/\d{4}-\d{2}-\d{2}/)?.[0] || text.match(/日期[：:]\s*(\d{4}-\d{2}-\d{2})/)?.[1] || fs.statSync(full).mtime.toISOString().slice(0, 10)
      // 有「结论」就用结论的第一句
      const rest = text.split(/^#+\s*(?:\d+[.、]\s*)?结论.*$/m)[1] || text
      const intro = (rest.split('\n').find((l) => l.trim() && !/^(#|>|\||```|---|\s)/.test(l)) || '').replace(/^([-*]|\d+[.)])\s+/, '')
      return { file, title, date, intro: intro.replace(/[*`_]/g, '').slice(0, 160), raw: file.startsWith('raw/') }
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.file.localeCompare(b.file))
}

export function readReport(mediaRoot, id, file) {
  if (!ID.test(id) || !walk(path.join(mediaRoot, id, 'research')).includes(file)) throw new Error('没有这份调研')
  return fs.readFileSync(path.join(mediaRoot, id, 'research', file), 'utf8')
}

const today = () => {
  const d = new Date()
  return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

/** 自己写一篇：research/日期-标题.md，返回文件名 */
export function createReport(mediaRoot, id, title) {
  const name = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 200)
  if (!name) throw new Error('标题不能为空')
  if (!ID.test(id) || !fs.existsSync(path.join(mediaRoot, id))) throw new Error('账号不存在')
  const dir = path.join(mediaRoot, id, 'research')
  fs.mkdirSync(dir, { recursive: true })
  const slug = [...name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')].slice(0, 30).join('') || '调研'
  for (let n = 1; ; n++) {
    const file = `${today()}-${slug}${n > 1 ? `-${n}` : ''}.md`
    try {
      fs.writeFileSync(path.join(dir, file), `# ${name}\n`, { flag: 'wx' })
      return file
    } catch (e) {
      if (e.code !== 'EEXIST' || n > 99) throw e
    }
  }
}

/** base 是编辑前的原文；文件已经不是那样了就不写，免得盖掉 AI 刚改的 */
export function saveReport(mediaRoot, id, file, body, base) {
  if (typeof body !== 'string' || typeof base !== 'string') throw new Error('内容不对')
  if (String(file).startsWith('raw/')) throw new Error('原始数据不能改')
  if (readReport(mediaRoot, id, file) !== base) throw new Error('这份文件刚被别处改过，没有保存。先复制你写的，刷新后再改')
  const full = path.join(mediaRoot, id, 'research', file)
  fs.writeFileSync(`${full}.tmp`, body)
  fs.renameSync(`${full}.tmp`, full)
}

/** 移到 research/.trash，不真的删 */
export function removeReport(mediaRoot, id, file) {
  if (String(file).startsWith('raw/')) throw new Error('原始数据不能删')
  readReport(mediaRoot, id, file)
  const dir = path.join(mediaRoot, id, 'research')
  fs.mkdirSync(path.join(dir, '.trash'), { recursive: true })
  fs.renameSync(path.join(dir, file), path.join(dir, '.trash', `${Date.now()}-${path.basename(file)}`))
}

/** 参考归哪些账号。「通用」这类不是账号的写法照旧留着。 */
export function setReferenceAccounts(refsRoot, mediaRoot, entryName, accounts) {
  const dir = path.join(refsRoot, String(entryName || ''))
  if (!entryName || /[/\\]|^\./.test(entryName) || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('没有这条参考')
  const isAccount = (id) => typeof id === 'string' && ID.test(id) && fs.existsSync(path.join(mediaRoot, id))
  if (!Array.isArray(accounts) || !accounts.every(isAccount)) throw new Error('账号不存在')
  const file = path.join(dir, 'meta.json')
  const meta = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  const kept = (Array.isArray(meta.projects) ? meta.projects : []).filter((p) => !isAccount(p))
  meta.projects = [...new Set([...kept, ...accounts])]
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(meta, null, 2) + '\n')
  fs.renameSync(`${file}.tmp`, file)
}

/** 返回 true 表示已经处理了这个请求 */
export function handleResearch(req, res, pathname, params, { mediaRoot, refsRoot }) {
  const send = (code, data) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  if (req.method === 'GET' && pathname === '/api/research') {
    try {
      send(200, { body: readReport(mediaRoot, params.get('projectId') || '', params.get('file') || '') })
    } catch (err) {
      send(404, { error: String(err?.message || err) })
    }
    return true
  }
  if (req.method !== 'POST' || !['/api/references/accounts', '/api/research'].includes(pathname)) return false
  let body = ''
  req.on('data', (c) => {
    body += c
    if (body.length > 1 << 21) req.destroy()
  })
  req.on('end', () => {
    try {
      const b = JSON.parse(body || '{}')
      if (pathname === '/api/research') {
        // { projectId, title } 新建；{ projectId, file, body, base } 保存；{ projectId, file, remove: true } 移到 .trash
        const id = String(b.projectId || '')
        if (!b.file) return send(200, { file: createReport(mediaRoot, id, b.title) })
        if (b.remove === true) removeReport(mediaRoot, id, b.file)
        else saveReport(mediaRoot, id, b.file, b.body, b.base)
        return send(200, { file: b.file })
      }
      const { entryName, accounts } = b
      setReferenceAccounts(refsRoot, mediaRoot, entryName, accounts)
      send(200, { ok: true })
    } catch (err) {
      send(400, { error: String(err?.message || err) })
    }
  })
  return true
}
