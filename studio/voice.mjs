// 口播：给创作专区读口播和音色库，存用户边听边做的标记。规则和 ooomni voice 是同一套。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createVoices, PRESETS, TRY } from '../src/voice/library.mjs'
import { askFor, askScript, FOLDER, openVoiceover } from '../src/voice/voiceover.mjs'
import { engine, needEngine, speak as speakAloud, supported } from '../src/voice/engine.mjs'
import { CMD } from '../src/workspace.mjs'
import { checkOwner } from './owner.mjs'


const MAX_BODY = 6e6 // 30 秒录音编码后大约 2 MB

const plainName = (s) => typeof s === 'string' && s && !s.startsWith('.') && !/[\\/]/.test(s)

export function createVoice({ root, mediaRoot, speak = speakAloud }) {
  const voices = createVoices(root)
  const open = (projectId, postId) => {
    const dir = [projectId, postId].every(plainName) && path.join(mediaRoot, projectId, 'posts', postId)
    if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error('没有这条作品')
    return openVoiceover(dir)
  }

  function read({ projectId, postId }) {
    const vo = open(projectId, postId)
    const built = vo.built()
    const chosen = vo.state().voice || built?.voice || ''
    const marks = built ? vo.marks() : []
    const script = vo.script()
    const approved = vo.approved()
    const media = (file) => `/media/${[projectId, 'posts', postId, ...FOLDER.split('/'), ...file.split('/')].map(encodeURIComponent).join('/')}?v=${encodeURIComponent(built.madeAt)}`
    const share = (file) => {
      const m4a = file.replace(/\.wav$/, '.m4a')
      return media(fs.existsSync(vo.at(m4a)) ? m4a : file)
    }
    return {
      script: { ...script, approved, ask: askScript(postId, script.items, approved, CMD, chosen) },
      chosen,
      outdated: vo.outdated(),
      built: built && {
        voice: built.voice, seconds: built.seconds, madeAt: built.madeAt, url: media('full.wav'), download: share('full.wav'),
        sections: built.sections.map(({ file, ...s }) => ({ ...s, download: share(file) })),
        lines: built.lines,
      },
      marks: marks.map(({ key, kind, note }) => ({ key, kind, note })),
      ask: built && (marks.length || chosen !== built.voice) ? askFor(postId, marks, CMD, chosen === built.voice ? '' : chosen) : '',
      voices: voices.forAccount(projectId).map((v) => ({
        name: v.name,
        about: about(v),
        account: v.account,
        url: v.preview || v.sample ? `/api/voice/listen?${new URLSearchParams({ name: v.name })}` : '',
      })),
    }
  }

  /**
   * { key, kind, note } 标一句（kind 空就是取消）；{ voice } 换音色；{ items, version, approve? } 存稿子，approve 就是定稿
   * @param {{ projectId: string, postId: string, items?: object[], version?: string, approve?: boolean, key?: string, kind?: string, note?: string, voice?: string }} change
   */
  function save({ projectId, postId, key, kind, note, voice, items, version, approve }) {
    const vo = open(projectId, postId)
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
      engine: { supported: supported(), quality: e.quality, clone: Boolean(e.python && e.models.clone), preset: Boolean(e.python && e.models.preset) },
    }
  }

  let speaking = false
  /**
   * { op: add | edit | remove | preview, name, ... }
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
        if (size > MAX_BODY) throw new Error('录音太大了，剪到 30 秒以内')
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

  return { read, save, library, manage, owners: () => voices.list().map((v) => ({ name: v.name, account: v.account })), handle }
}
