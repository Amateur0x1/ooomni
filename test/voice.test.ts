import { test, afterAll, beforeEach } from 'vitest'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { compare, dropRows, langOf, formatItems, parseScript, readItems } from '../src/voice/script.mjs'
import { createVoices, signature } from '../src/voice/library.mjs'
import { askFor, openVoiceover } from '../src/voice/voiceover.mjs'
import { readWav, secondsOf, silence, writeWav } from '../src/voice/wav.mjs'
import { createVoice } from '../studio/voice.mjs'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-voice-test-')))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
let root = '', post = '', n = 0
beforeEach(() => {
  root = path.join(tmp, `home${n++}`)
  post = path.join(root, 'media', 'kitchen', 'posts', 'M01')
  fs.mkdirSync(post, { recursive: true })
  fs.writeFileSync(path.join(root, 'ooomni.json'), '{}')
})
const wavOf = (seconds: number) => {
  const file = path.join(tmp, `s${seconds}.wav`)
  writeWav(file, [silence(seconds)])
  return file
}
const own = (name = '我的声音', extra = {}) => createVoices(root).add({ name, kind: 'clone', wav: wavOf(10), said: '原话', rights: 'own', ...extra } as any)

const SCRIPT = '# 说明\n## 开头\n第一句。|0.4\n第二句，\n## 结尾\n第三句。|0.3\n第一句。\n'
/** 假装念好：每句一秒 */
function made(script = SCRIPT) {
  const vo = openVoiceover(post)
  fs.mkdirSync(vo.at('lines'), { recursive: true })
  if (script) fs.writeFileSync(vo.at('script.txt'), script)
  const fill = () => {
    const missing = vo.missing(vo.plan('sig'))
    for (const l of missing) writeWav(l.file, [silence(1)])
    vo.build(vo.plan('sig'), { voice: '我的声音', sig: 'sig' })
    return missing.map((l: any) => l.text)
  }
  return { vo, fill, first: fill() }
}

test('分句稿：段落、停顿、说明；看不懂的说在第几行', () => {
  const lines = parseScript(SCRIPT)
  assert.deepEqual(lines.map((l) => [l.row, l.section, l.text, l.pause]), [[2, '开头', '第一句。', 0.4], [3, '开头', '第二句，', 1], [5, '结尾', '第三句。', 0.3], [6, '结尾', '第一句。', 0.5]])
  assert.equal(parseScript('没有标点\r\n下一句')[0].pause, 0.25)
  assert.equal(parseScript('一句｜0')[0].pause, 0)
  assert.throws(() => parseScript('好的\n一句|很久'), /第 2 行/)
  assert.throws(() => parseScript('……|0.5'), /第 1 行/)
  assert.throws(() => parseScript('# 只有说明'), /空的/)
  assert.throws(() => parseScript('一句|60'), /太久/)
  assert.equal(dropRows('a\nb\nc', new Set([1])), 'a\nc')
  assert.deepEqual(['你好 AI', 'Hello', 'こんにちは', '안녕'].map(langOf), ['Chinese', 'English', 'Japanese', 'Korean'])
})

test('核对：标点和大小写不算，念错、漏掉、多出来的指到那一句', () => {
  const lines = ['评论区里甩给我。', 'Hello World', '一个一个发。', '再见'].map((text) => ({ text }))
  assert.deepEqual(compare(lines, '评论区里，甩给我 hello world 一个一个发 再见'), [])
  assert.deepEqual(compare(lines, '平论区里甩给我helloworld一个发再见好').map((x) => x.n), [1, 3, 4])
})

test('声音文件：写了能读回来，别的格式不收', () => {
  assert.equal(secondsOf(readWav(wavOf(2))), 2)
  const bad = path.join(tmp, 'bad.wav')
  fs.writeFileSync(bad, 'RIFFxxxxWAVE')
  assert.throws(() => readWav(bad), /WAV/)
})

test('音色库：克隆要说明是谁的声音，名字不能跑到文件夹外面', () => {
  assert.throws(() => own('a', { rights: undefined }), /本人/)
  assert.throws(() => own('a', { said: ' ' }), /原话/)
  assert.throws(() => own('a', { wav: wavOf(2) }), /秒/)
  for (const name of ['../x', '.x', '', 'a/b']) assert.throws(() => own(name), /名字/)
  own('我的声音', { account: 'kitchen' })
  assert.throws(() => own(), /已经有/)
  const voices = createVoices(root)
  const p = voices.add({ name: '旁白', kind: 'preset', speaker: 'uncle_fu', style: '慢一点' } as any)
  assert.throws(() => voices.add({ name: '别人', kind: 'preset', speaker: 'nobody' } as any), /自带音色/)
  assert.deepEqual(voices.forAccount('travel').map((v) => v.name), ['旁白'])
  assert.equal(voices.forAccount('kitchen').length, 2)
  assert.notEqual(signature(p), signature({ ...p, style: '快一点' }))
  assert.notEqual(signature(p, '/a/8bit'), signature(p, '/a/bf16'))
})

test('只念新的和改过的；同样的话念两遍是两份', () => {
  const { vo, fill, first } = made()
  assert.equal(first.length, 4)
  assert.equal(new Set(vo.plan('sig').map((l: any) => l.key)).size, 4)
  assert.deepEqual(fill(), [])
  fs.writeFileSync(vo.at('script.txt'), SCRIPT.replace('第二句', '改过的'))
  assert.equal(vo.outdated(), true)
  assert.deepEqual(fill(), ['改过的，'])
  assert.equal(vo.outdated(), false)
  assert.equal(vo.missing(vo.plan('other')).length, 4)
})

test('拼起来：时间对得上，每段另存一份', () => {
  const b = made().vo.built()
  assert.deepEqual(b.lines.map((l: any) => [l.start, l.end]), [[0, 1], [1.4, 2.4], [3.4, 4.4], [4.7, 5.7]])
  assert.deepEqual(b.sections.map((s: any) => [s.name, s.start, s.end]), [['开头', 0, 2.4], ['结尾', 3.4, 5.7]])
  const { vo } = made('')
  assert.equal(secondsOf(readWav(vo.at('full.wav'))), 6.2)
  assert.deepEqual(b.sections.map((s: any) => Math.round(secondsOf(readWav(vo.at(s.file))) * 10) / 10), [2.4, 2.3])
})

test('标记：删掉和重念自己做，改完就消失；改停顿要停顿真的变了', () => {
  const { vo, fill } = made()
  const [a, b, c, d] = vo.built().lines
  vo.mark(a.key, 'delete')
  vo.mark(d.key, 'redo', ' 太赶 ')
  vo.mark(c.key, 'pause', '久一点')
  assert.deepEqual(vo.marks().map((m: any) => [m.n, m.kind, m.note]), [[1, 'delete', ''], [3, 'pause', '久一点'], [4, 'redo', '太赶']])
  assert.throws(() => vo.mark(b.key, 'nope'), /标记/)
  assert.throws(() => vo.mark('x', 'redo'), /重新生成/)
  // 删掉的那句和要重念的那句字一样，重念的也不能漏
  assert.deepEqual(vo.applyMarks('sig'), { deleted: 1, again: 1 })
  assert.deepEqual(fill(), ['第一句。'])
  assert.equal(vo.source(), '# 说明\n## 开头\n第二句，\n## 结尾\n第三句。|0.3\n第一句。\n')
  assert.deepEqual(vo.marks().map((m: any) => m.kind), ['pause'])
  fs.writeFileSync(vo.at('script.txt'), vo.source().replace('0.3', '0.8'))
  fill()
  assert.deepEqual(vo.marks(), [])
})

test('换了音色，标了删掉的照样删，不会漏', () => {
  const { vo } = made()
  vo.mark(vo.built().lines[2].key, 'delete')
  vo.mark(vo.built().lines[1].key, 'redo')
  assert.deepEqual(vo.applyMarks('另一个'), { deleted: 1, again: 1 })
  assert.equal(vo.source().includes('第三句'), false)
  assert.deepEqual(vo.state().takes, {})
})

test('全部标了删掉就停下来，稿子不动', () => {
  const { vo } = made('一句。')
  vo.mark(vo.built().lines[0].key, 'delete')
  assert.throws(() => vo.applyMarks('sig'), /没有剩下/)
  assert.equal(vo.source(), '一句。')
})

test('对稿：读出来再存回去一个字不差；念的时候不会念到「改」', () => {
  const src = '# 说明\n## 开头\n第一句。|0.4\n# 改：太书面\n第二句，\n\n## 结尾\n第三句。\n'
  assert.equal(formatItems(readItems(src)), src)
  assert.equal(readItems(src)[2].note, '太书面')
  assert.equal(parseScript(src).length, 3)
  assert.equal(formatItems([{ type: 'line', text: ' 一\n句 ', pause: '' }, { type: 'line', text: ' ' }]), '一 句\n')
  assert.throws(() => formatItems([{ type: 'line', text: '一|句' }]), /不能有/)
  assert.throws(() => formatItems([{ type: 'line', text: '' }]), /空的/)
})

test('对稿：存、定稿、再改就不算定稿；别处改过不会盖掉', () => {
  const voice = createVoice({ root, mediaRoot: path.join(root, 'media'), ai: () => true })
  const at = { projectId: 'kitchen', postId: 'M01' }
  assert.deepEqual(voice.read(at).script, { version: '', items: [], approved: false, ask: '' })
  const line = (text: string, note = '') => ({ type: 'line', text, pause: null, note })
  const one = voice.save({ ...at, items: [line('一句。', '短一点')], version: '' })
  assert.match(one.script.ask, /有 1 句想让你改[\s\S]*短一点[\s\S]*先不要生成/)
  const two = voice.save({ ...at, items: [line('短句。')], version: one.script.version, approve: true })
  assert.equal(two.script.approved, true)
  assert.match(two.script.ask, /定稿了。运行 .*voice say M01/)
  assert.throws(() => voice.save({ ...at, items: [line('旧的。')], version: one.script.version }), /别处改过/)
  assert.equal(voice.save({ ...at, items: [line('又改。')], version: two.script.version }).script.approved, false)
})

test('Studio：标一句、取消、换音色，给 AI 的话跟着变', () => {
  own()
  own('认真')
  own('别人家的', { account: 'travel' })
  const { vo } = made()
  const voice = createVoice({ root, mediaRoot: path.join(root, 'media'), ai: () => true })
  const at = { projectId: 'kitchen', postId: 'M01' }
  const d = voice.read(at)
  assert.equal(d.ask, '')
  assert.equal(d.built.lines.length, 4)
  assert.deepEqual(d.voices.map((v) => v.name).sort(), ['我的声音', '认真'].sort())
  const marked = voice.save({ ...at, key: vo.built().lines[1].key, kind: 'edit', note: '改成别的' })
  assert.match(marked.ask, /第 2 句「第二句，」：改写。改成别的/)
  assert.match(voice.save({ ...at, voice: '认真' }).ask, /音色换成「认真」/)
  assert.throws(() => voice.save({ ...at, voice: '别人家的' }), /不能用/)
  assert.equal(voice.save({ ...at, voice: '我的声音' }).ask, marked.ask)
  assert.equal(voice.save({ ...at, key: vo.built().lines[1].key, kind: '' }).ask, '')
  for (const postId of ['../M01', '', 'M99']) assert.throws(() => voice.read({ projectId: 'kitchen', postId }), /没有这条作品/)
  assert.ok(askFor('M01', [], 'x', '认真').includes('x voice say M01 --marks'))
})

test('两档模型：自己认出是哪一档，能来回切，没下完的不算', () => {
  const config = path.join(tmp, `config${n}`)
  const model = (name: string, extra: object, weights = true) => {
    const dir = path.join(root, name)
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ tts_model_type: 'base', ...extra }))
    if (weights) fs.writeFileSync(path.join(dir, 'model.safetensors'), '')
    return dir
  }
  const setup = (...args: string[]) => spawnSync('node', [fileURLToPath(new URL('../bin/ooomni.mjs', import.meta.url)), 'voice', 'setup', ...args], { encoding: 'utf8', env: { ...process.env, XDG_CONFIG_HOME: config } })
  const saved = () => JSON.parse(fs.readFileSync(path.join(config, 'ooomni', 'voice.json'), 'utf8'))
  assert.match(setup().stdout, /Base-8bit，约 3.1 GB/)
  assert.match(setup('--quality', '16bit').stdout, /Base-bf16，约 4.5 GB/)
  assert.match(setup('--quality', '4bit').stderr, /只有 8bit/)
  assert.match(setup('--model', model('half', {}, false)).stderr, /没有完整/)
  assert.match(setup('--model', model('small', { quantization: { bits: 4 } })).stderr, /4bit/)
  assert.match(setup('--model', model('other', { tts_model_type: 'custom_voice' })).stderr, /不能用来做克隆/)
  setup('--model', model('a', { quantization: { bits: 8 } }))
  setup('--model', model('b', {}))
  fs.writeFileSync(path.join(config, 'ooomni', 'voice.json'), JSON.stringify({ ...saved(), python: process.execPath }))
  assert.equal(saved().quality, '16bit')
  assert.match(setup('--quality', '8bit').stdout, /现在用 8bit/)
  assert.equal(saved().quality, '8bit')
})

test('管理音色：改名时作品跟着走，换归属，删掉的能找回', () => {
  own()
  const { vo } = made()
  vo.setVoice('我的声音')
  const voices = createVoices(root)
  assert.deepEqual(voices.used(), { 我的声音: [{ account: 'kitchen', post: 'M01' }] })
  voices.add({ name: '旁白', kind: 'preset', speaker: 'uncle_fu' } as any)
  assert.throws(() => voices.edit('我的声音', { to: '旁白' }), /已经有/)
  assert.throws(() => voices.edit('我的声音', { to: '../x' }), /名字/)
  assert.throws(() => voices.edit('我的声音', { said: '' }), /原话/)
  fs.writeFileSync(path.join(voices.dir, '旁白', 'preview.wav'), '')
  assert.equal(voices.edit('旁白', { account: 'kitchen' }).preview !== '', true)
  assert.equal(voices.edit('旁白', { style: '慢' }).preview, '')
  const v = voices.edit('我的声音', { to: '我，聊天', account: 'kitchen' })
  assert.deepEqual([v.name, v.account, v.said], ['我，聊天', 'kitchen', '原话'])
  assert.deepEqual([vo.state().voice, vo.built().voice, vo.outdated()], ['我，聊天', '我，聊天', false])
  assert.ok(fs.existsSync(path.join(voices.remove('我，聊天'), 'sample.wav')))
  assert.deepEqual(voices.list().map((x) => x.name), ['旁白'])
  assert.equal(vo.built().lines.length, 4)
})

test('音色页：加、改、删走同一套规则，别的账号名不收', async () => {
  const voice = createVoice({ root, mediaRoot: path.join(root, 'media'), ai: () => true })
  const wav = fs.readFileSync(wavOf(10)).toString('base64')
  const add = { op: 'add', kind: 'clone', name: '新的', account: 'kitchen', said: '原话', rights: 'own', wav }
  await assert.rejects(voice.manage({ ...add, account: '../x' }), /没有这个账号/)
  await assert.rejects(voice.manage({ ...add, rights: '' }), /本人/)
  await assert.rejects(voice.manage({ ...add, wav: 'AAAA' }), /WAV/)
  assert.deepEqual((await voice.manage(add)).voices.map((v) => [v.name, v.account, Boolean(v.sample), v.preview]), [['新的', 'kitchen', true, '']])
  await voice.manage({ op: 'edit', name: '新的', account: '' })
  assert.deepEqual(voice.owners(), [{ name: '新的', account: '' }])
  await assert.rejects(voice.manage({ op: '别的', name: '新的' }), /不认识/)
  assert.deepEqual((await voice.manage({ op: 'remove', name: '新的' })).voices, [])
})

test('命令：没装好时什么都不改，读标记不用装', () => {
  own()
  const { vo } = made()
  vo.mark(vo.built().lines[0].key, 'delete')
  const run = (...args: string[]) => spawnSync('node', [fileURLToPath(new URL('../bin/ooomni.mjs', import.meta.url)), 'voice', ...args], { encoding: 'utf8', env: { ...process.env, OOOMNI_HOME: root, XDG_CONFIG_HOME: path.join(tmp, 'config') } })
  const say = run('say', 'M01', '--marks')
  assert.equal(say.status, 1)
  assert.equal(vo.source(), SCRIPT)
  assert.match(run('marks', 'M01').stdout, /第 1 句\t删掉\t第一句。\n\(1\)/)
  assert.match(run('list').stdout, /我的声音\t公用\t克隆，本人/)
  assert.match(run('add', '新的', '--preset', 'vivian').stdout, /加好了/)
})

/** 假录音：安静一会儿，点一下鼠标，再安静，然后说话 */
const spoken = (seconds: number, level = 0.1) => {
  const tone = Buffer.alloc(24000 * seconds * 2)
  for (let i = 0; i < tone.length / 2; i++) tone.writeInt16LE(Math.round(Math.sin(i / 20) * level * 32767), i * 2)
  const file = path.join(tmp, 'take.wav')
  writeWav(file, [silence(0.3), tone.subarray(0, 24000 * 0.02 * 2), silence(0.5), tone, silence(0.6)])
  return fs.readFileSync(file)
}

test('录音：剪掉两头的安静和鼠标声，音量拉齐，没声音的不收', () => {
  const { vo } = made()
  const [a] = vo.plan('sig')
  const t = vo.record({ line: a.line, text: a.text, raw: Buffer.from('raw'), wav: spoken(2, 0.05) })
  assert.ok(Math.abs(t.seconds - 2.12) < 0.03, String(t.seconds))
  const pcm = readWav(vo.fileOf(`me-${t.id}`))
  let peak = 0
  for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)) / 32768)
  assert.ok(peak > 0.1 && peak < 0.16, String(peak))
  assert.equal(fs.readFileSync(vo.at('recorded', `${t.id}-raw.wav`), 'utf8'), 'raw')
  assert.match(vo.record({ line: a.line, text: a.text, wav: spoken(1, 1) } as any).warn, /破音/)
  const before = fs.readdirSync(vo.at('recorded')).length
  assert.throws(() => vo.record({ line: a.line, text: a.text, wav: fs.readFileSync(wavOf(1)) } as any), /没录到/)
  assert.equal(fs.readdirSync(vo.at('recorded')).length, before)
})

test('录音：顶替 AI 那一句，换音色、改标点都还在，AI 不会重念它', () => {
  const { vo, fill } = made()
  const [a, b] = vo.plan('sig')
  vo.record({ line: b.line, text: b.text, wav: spoken(2) } as any)
  assert.equal(vo.rebuild(), true)
  assert.deepEqual(vo.built().lines.map((l: any) => Boolean(l.mine)), [false, true, false, false])
  assert.equal(vo.missing(vo.plan('别的音色')).length, 3)
  vo.mark(vo.built().lines[1].key, 'redo')
  assert.deepEqual(vo.applyMarks('sig'), { deleted: 0, again: 0 })
  fs.writeFileSync(vo.at('script.txt'), vo.source().replace('第二句，', '第二句！'))
  assert.ok(vo.plan('sig')[1].mine)
  // 换回 AI：标点改过，AI 那句要重新念
  vo.useTake(b.line, '')
  assert.equal(vo.rebuild(), false)
  assert.deepEqual(fill(), ['第二句！'])
  assert.throws(() => vo.useTake(a.line, '../x'), /没有这遍/)
})

test('录音：稿子改了也不丢，能放到新的那句；删掉的能找回', () => {
  const { vo } = made()
  const a = vo.plan('sig')[2]
  const t = vo.record({ line: a.line, text: a.text, wav: spoken(1) } as any)
  const voice = createVoice({ root, mediaRoot: path.join(root, 'media'), ai: () => true })
  const at = { projectId: 'kitchen', postId: 'M01' }
  fs.writeFileSync(vo.at('script.txt'), vo.source().replace('第三句。', '换过的。'))
  const d = voice.read(at)
  assert.deepEqual(d.recording.others.map((x: any) => x.id), [t.id])
  const moved = voice.save({ ...at, use: { line: d.recording.lines[2].line, id: t.id } })
  assert.equal(moved.recording.lines[2].use, t.id)
  assert.equal(moved.built.lines[2].text, '换过的。')
  const gone = voice.save({ ...at, drop: t.id })
  assert.equal(gone.recording.lines[2].takes.length, 0)
  assert.equal(gone.outdated, true)
  assert.ok(fs.existsSync(vo.at('recorded', '.trash', `${t.id}.wav`)))
})

test('录音：没有音色也行，全部自己录完就拼好了', () => {
  const voice = createVoice({ root, mediaRoot: path.join(root, 'media'), ai: () => true })
  const at = { projectId: 'kitchen', postId: 'M01' }
  let d: any = voice.save({ ...at, items: [{ type: 'line', text: '一句。' }, { type: 'line', text: '两句。' }], version: '' })
  const wav = spoken(1).toString('base64')
  for (const l of d.recording.lines) {
    assert.equal(d.built, null)
    d = voice.save({ ...at, take: { line: l.line, text: l.text, raw: wav, wav } })
  }
  assert.equal(d.built.lines.length, 2)
  assert.equal(d.outdated, false)
})

test('AI 配音关掉：不再叫 AI 念，稿子和录音照常；命令行和网页看到的一样', () => {
  const { vo } = made()
  const env = { ...process.env, XDG_CONFIG_HOME: path.join(root, 'config'), OOOMNI_HOME: root }
  const cli = (...args: string[]) => spawnSync('node', [fileURLToPath(new URL('../bin/ooomni.mjs', import.meta.url)), ...args], { encoding: 'utf8', env })
  assert.match(cli('config').stdout, /^ai-voice\toff\t/) // 没装过，也没选过
  cli('config', 'ai-voice', 'on')
  assert.equal(cli('config', 'ai-voice').stdout.trim(), 'on')
  assert.equal(cli('config', 'ai-voice', '也许').status, 1)
  assert.equal(cli('config', 'nope').status, 1)
  cli('config', 'ai-voice', 'off')
  assert.match(cli('voice', 'try', 'x').stderr, /关掉了 AI 配音/)
  fs.writeFileSync(vo.at('script.txt'), vo.source() + '新的一句。\n')
  assert.match(cli('voice', 'say', 'M01').stderr, /第 5 句还没有声音/)
  const at = { projectId: 'kitchen', postId: 'M01' }
  const voice = createVoice({ root, mediaRoot: path.join(root, 'media'), ai: () => false })
  const d = voice.save({ ...at, items: voice.read(at).script.items, version: voice.read(at).script.version, approve: true })
  assert.deepEqual([d.ai, d.script.approved, d.script.ask], [false, true, ''])
})
