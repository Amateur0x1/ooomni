// 标题和封面：候选存在作品文件夹里，选中的写进各平台，旧封面不会被盖掉
import { test, beforeEach, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createCover, formatTitles, parseTitles } from '../studio/cover.mjs'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-cover-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const at = { projectId: 'kitchen', postId: 'M01' }
const post = path.join(root, 'kitchen/posts/M01')
const put = (file: string, data: string) => {
  fs.mkdirSync(path.dirname(path.join(post, file)), { recursive: true })
  fs.writeFileSync(path.join(post, file), data)
}
let saved: Record<string, any> = {}
const cover = createCover({ mediaRoot: root, loadConfig: () => saved, saveConfig: (_: string, c: any) => { saved = c } })
beforeEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
  saved = { xhs: { title: '', body: '正文' }, douyin: { title: '旧' } }
  put('raw/draft.md', '稿')
})

test('标题文件：理由和要改的跟着上一个标题，标题里可以有竖线', () => {
  const items = [{ text: '3.0｜一人做的 | App', why: '最火的写法', note: '' }, { text: '第二个', why: '', note: '短一点' }]
  assert.deepEqual(parseTitles(formatTitles(items)), items)
  assert.deepEqual(parseTitles('# 理由：前面没有标题\r\n\r\n甲\r\n# 改: 乙'), [{ text: '甲', why: '', note: '乙' }])
  assert.throws(() => formatTitles([{ text: '#标签' }]), /#/)
})

test('存标题要对得上版本，免得盖掉 AI 刚写的', () => {
  const { version } = cover.read(at).titles
  const next = cover.save({ ...at, items: [{ text: ' 甲 ' }, { text: '' }], version })
  assert.deepEqual(next.titles.items.map((i) => i.text), ['甲'])
  assert.throws(() => cover.save({ ...at, items: [], version }), /刚被改过/)
})

test('封面：有叫封面的就只列它们，一样的只列一次，用到平台时不盖旧的', () => {
  put('raw/cover/封面-3x4.png', '新')
  put('raw/cover/界面截图.png', '素材')
  put('xhs/封面-3x4.png', '旧')
  assert.deepEqual(cover.read(at).covers.map((c) => c.path), ['raw/cover/封面-3x4.png', 'xhs/封面-3x4.png'])
  cover.save({ ...at, use: { platform: 'xhs', cover: 'raw/cover/封面-3x4.png' } })
  assert.equal(decodeURIComponent(saved.xhs.coverUrl), '/media/kitchen/posts/M01/xhs/封面-3x4-2.png')
  assert.equal(saved.xhs.body, '正文')
  assert.equal(fs.readFileSync(path.join(post, 'xhs/封面-3x4.png'), 'utf8'), '旧')
  cover.save({ ...at, use: { platform: 'xhs', cover: 'raw/cover/封面-3x4.png' } })
  assert.equal(fs.readdirSync(path.join(post, 'xhs')).length, 2)
  const list = cover.read(at).covers
  assert.equal(list.length, 2)
  assert.ok(list[0].copies.includes(saved.xhs.coverUrl))
  cover.save({ ...at, use: { platform: 'douyin', landscape: true, cover: 'raw/cover/封面-3x4.png' } })
  assert.match(saved.douyin.coverUrlLandscape, /douyin/)
})

test('选标题只改那一个平台；写了要改的，复制给 AI 的话里就有', () => {
  put('raw/cover/a.jpg', '图')
  assert.match(cover.read(at).ask, /想标题和封面/)
  cover.save({ ...at, use: { platform: 'xhs', title: '甲' } })
  assert.deepEqual([saved.xhs, saved.douyin], [{ title: '甲', body: '正文' }, { title: '旧' }])
  const { ask, covers } = cover.save({ ...at, cover: 'raw/cover/a.jpg', note: '字大一点' })
  assert.equal(covers[0].note, '字大一点')
  assert.match(ask, /封面 raw\/cover\/a\.jpg：字大一点/)
  assert.equal(cover.save({ ...at, cover: 'raw/cover/a.jpg', note: '' }).covers[0].note, '')
})

test('不认识的作品、平台和路径都不收', () => {
  assert.throws(() => cover.read({ projectId: '..', postId: 'M01' }), /没有这条作品/)
  assert.throws(() => cover.save({ ...at, use: { platform: '../x', title: '甲' } }), /平台/)
  assert.throws(() => cover.save({ ...at, use: { platform: 'xhs', cover: '../../secret.png' } }), /没有这张封面/)
  assert.throws(() => cover.save({ ...at, use: { platform: 'xhs', landscape: true, cover: 'x' } }), /横版/)
  assert.throws(() => cover.save({ ...at, use: { platform: 'xhs', title: ' ' } }), /空/)
})
