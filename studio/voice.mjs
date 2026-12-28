// 口播：给创作专区读口播和音色库，存用户边听边做的标记。规则和 ooomni voice 是同一套。
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createVoices, PRESETS, TRY } from '../src/voice/library.mjs'
import { askFor, askScript, FOLDER, openVoiceover } from '../src/voice/voiceover.mjs'
import { aiVoice, engine, needEngine, setAiVoice, speak as speakAloud, supported } from '../src/voice/engine.mjs'
import { CMD } from '../src/workspace.mjs'
import { checkOwner } from './owner.mjs'

const MAX_BODY = 12e6 // 一句最长 40 秒，原声加上转好的，编码后大约 8 MB

const plainName = (s) => typeof s === 'string' && s && !s.startsWith('.') && !/[\\/]/.test(s)

export function createVoice({ root, mediaRoot, speak = speakAloud, ai = () => aiVoice().on }) {
  const voices = createVoices(root)
  const open = (projectId, postId) => {
    const dir = [projectId, postId].every(plainName) && path.join(mediaRoot, projectId, 'posts', postId)
    if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error('没有这条作品')
    return openVoiceover(dir)
  }

  // 下载用的 m4a 在后面慢慢转，不耽误接着录；没转好之前下载到的是 wav
  const sharing = new Set()
  async function share(vo) {
    if (process.platform !== 'darwin' || sharing.has(vo.dir)) return
    sharing.add(vo.dir)
    try {
      for (let again = true; again; ) {
        const made = vo.built().madeAt
        again = false
        for (const f of vo.soundFiles()) {
          const to = vo.at(f.replace(/\.wav$/, '.m4a'))
          const half = `${to}.part`
          const ok = await new Promise((done) => execFile('afconvert', ['-f', 'm4af', '-d', 'aac@48000', '-b', '128000', vo.at(f), half], (err) => done(!err)))
          again = vo.built().madeAt !== made // 转的时候又录了新的，这份作废
          if (ok && !again) fs.renameSync(half, to)
          else fs.rmSync(half, { force: true })
          if (again) break
        }
      }
    } catch (err) {
      console.error('[voice] m4a:', err)
    } finally {
      sharing.delete(vo.dir)
    }
  }

  /** 录音页要的：每一句有哪几遍，现在用哪个；others 是稿子改了以后没有主的录音 */
  function recording(vo, media) {
    const all = vo.recorded().takes.map((t) => ({ id: t.id, line: t.line, text: t.text, seconds: t.seconds, at: t.at, warn: t.warn, url: media(`recorded/${t.id}.wav`, t.id), raw: fs.existsSync(vo.at('recorded', `${t.id}-raw.wav`)) ? media(`recorded/${t.id}-raw.wav`, t.id) : '' }))
    let plan = []
    try {
      plan = vo.plan(vo.built()?.sig ?? '')
    } catch {
      // 稿子还没有，或者有一行看不懂
    }
    const known = new Set(plan.map((l) => l.line))
    return {
      lines: plan.map((l) => ({ line: l.line, n: l.n, section: l.section, text: l.text, use: l.mine, ai: fs.existsSync(vo.fileOf(l.ai)) ? media(`lines/${l.ai}.wav`, l.ai) : '', takes: all.filter((t) => t.line === l.line) })),
      others: all.filter((t) => !known.has(t.line)),
    }
  }

  function read({ projectId, postId }) {
    const vo = open(projectId, postId)
    const built = vo.built()
    const chosen = vo.state().voice || built?.voice || ''
    const marks = built ? vo.marks() : []
    const script = vo.script()
    const approved = vo.approved()
    const on = ai()
    const media = (file, v = built.madeAt) => `/media/${[projectId, 'posts', postId, ...FOLDER.split('/'), ...file.split('/')].map(encodeURIComponent).join('/')}?v=${encodeURIComponent(v)}`
    const share = (file) => {
      const m4a = file.replace(/\.wav$/, '.m4a')
      return media(fs.existsSync(vo.at(m4a)) ? m4a : file)
    }
    return {
      script: { ...script, approved, ask: askScript(postId, script.items, approved && on, CMD, chosen) },
      ai: on,
      chosen,
      outdated: vo.outdated(),
      built: built && {
        voice: built.voice, seconds: built.seconds, madeAt: built.madeAt, url: media('full.wav'), download: share('full.wav'),
        sections: built.sections.map(({ file, ...s }) => ({ ...s, download: share(file) })),
        lines: built.lines,
      },
      recording: recording(vo, media),
      marks: marks.map(({ key, kind, note }) => ({ key, kind, note })),
      ask: built && (marks.length || (on && chosen !== built.voice)) ? askFor(postId, marks, CMD, !on || chosen === built.voice ? '' : chosen) : '',
      voices: voices.forAccount(projectId).map((v) => ({
        name: v.name,
        about: about(v),
        account: v.account,
        url: v.preview || v.sample ? `/api/voice/listen?${new URLSearchParams({ name: v.name })}` : '',
      })),
    }
  }

  /**
   * { key, kind, note } 标一句（kind 空就是取消）；{ voice } 换音色；{ items, version, approve? } 存稿子，approve 就是定稿；
   * { take: { line, text, raw, wav } } 存一遍录音；{ use: { line, id } } 换成哪一遍，id 空就是 AI；{ drop: id } 删一遍
   * @param {{ projectId: string, postId: string, items?: object[], version?: string, approve?: boolean, key?: string, kind?: string, note?: string, voice?: string, take?: { line: string, text: string, raw?: string, wav: string }, use?: { line: string, id: string }, drop?: string }} change
   */
  function save({ projectId, postId, key, kind, note, voice, items, version, approve, take, use, drop }) {
    const vo = open(projectId, postId)
    if (take || use || drop) {
      if (take) vo.record({ line: String(take.line), text: take.text, raw: Buffer.from(String(take.raw || ''), 'base64'), wav: Buffer.from(String(take.wav || ''), 'base64') })
      else if (use) vo.useTake(String(use.line), String(use.id || ''))
      else vo.dropTake(String(drop))
      if (vo.source() !== null && vo.rebuild()) void share(vo)
      return read({ projectId, postId })
    }
    if (Array.isArray(items)) {
      vo.saveScript(items, version)
      if (approve) vo.approve()
      return read({ projectId, postId })
    }
    if (voice !== undefined) {
      if (!voices.forAccount(projectId).some((v) => v.name === voice)) throw new Error('这个账号不能用这个音色')
      vo.setVoice(voice)
    } else vo.mark(String(key), String(kind || ''), note)
    return read({ projectId, postId })
  }

  /** what：sample 原声，preview 是 AI 念的；不写就有什么给什么 */
  const sound = (name, what) => {
    const v = voices.get(name)
    return what === 'sample' ? v.sample : what === 'preview' ? v.preview : v.preview || v.sample
  }
  const about = (v) => (v.kind === 'clone' ? `克隆，${v.rights === 'own' ? '本人的声音' : '已获本人同意'}` : `自带音色，${PRESETS[v.speaker] || v.speaker}${v.style ? `，${v.style}` : ''}`)

  /** 音色页要的全部；归谁用由页面自己分 */
  function library() {
    const used = voices.used()
    const e = engine()
    return {
      voices: voices.list().map((v) => {
        const url = (what, file) => (file ? `/api/voice/listen?${new URLSearchParams({ name: v.name, what, v: String(fs.statSync(file).mtimeMs) })}` : '')
        return { name: v.name, kind: v.kind, about: about(v), account: v.account, said: v.said || '', style: v.style || '', sample: url('sample', v.sample), preview: url('preview', v.preview), used: used[v.name] || [] }
      }),
      presets: Object.entries(PRESETS).map(([id, text]) => ({ id, text })),
      engine: { on: ai(), supported: supported(), quality: e.quality, clone: Boolean(e.python && e.models.clone), preset: Boolean(e.python && e.models.preset) },
    }
  }

  let speaking = false
  /**
   * { op: add | edit | remove | preview, name, ... }；{ op: ai, on } 开关 AI 配音
   * @param {Record<string, any>} body
   */
  async function manage({ op, name, ...b }) {
    if (b.account !== undefined) checkOwner(mediaRoot, b.account)
    if (op === 'add') {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-voice-'))
      try {
        const wav = path.join(tmp, 'sample.wav')
        if (b.kind === 'clone') fs.writeFileSync(wav, Buffer.from(String(b.wav || ''), 'base64'))
        voices.add({ name, account: b.account, kind: b.kind === 'clone' ? 'clone' : 'preset', wav, said: b.said, rights: b.rights, speaker: b.speaker, style: b.style })
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true })
      }
    } else if (op === 'edit') voices.edit(name, { to: b.to, account: b.account, said: b.said, style: b.style })
    else if (op === 'remove') voices.remove(name)
    else if (op === 'ai') setAiVoice(b.on === true)
    else if (op === 'preview') {
      const v = voices.get(name)
      needEngine(v.kind)
      if (speaking) throw new Error('正在念另一个，等它念完再试')
      speaking = true
      try {
        await speak(v, [{ file: path.join(voices.dir, v.name, 'preview.wav'), text: TRY }])
      } finally {
        speaking = false
      }
    } else throw new Error('不认识这个操作')
    return library()
  }

  /** 是口播的请求就处理掉，返回 true */
  function handle(req, res, pathname, query, serveFile) {
    if (pathname === '/api/voice/listen' && req.method === 'GET') {
      let file = ''
      try {
        file = sound(query.get('name'), query.get('what'))
      } catch {
        // 下面回 404
      }
      if (file) serveFile(req, res, file)
      else {
        res.writeHead(404)
        res.end()
      }
      return true
    }
    const one = pathname === '/api/voice'
    if ((!one && pathname !== '/api/voices') || !['GET', 'POST'].includes(req.method)) return false
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size <= MAX_BODY) chunks.push(c)
    })
    req.on('end', async () => {
      let status = 200
      let data
      try {
        if (size > MAX_BODY) throw new Error('录音太大了，一次录短一点')
        const body = () => JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
        if (one) data = req.method === 'GET' ? read(Object.fromEntries(query)) : save(body())
        else data = req.method === 'GET' ? library() : await manage(body())
      } catch (err) {
        status = 400
        data = { error: String(err?.message || err) }
      }
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data))
    })
    return true
  }

  return { read, save, library, manage, ai, owners: () => voices.list().map((v) => ({ name: v.name, account: v.account })), handle }
}
