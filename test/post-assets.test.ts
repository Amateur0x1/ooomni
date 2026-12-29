// 作品素材：只属于一条作品，同名不盖，说明跟着文件，走不到作品外面
import { test, beforeEach, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { createPostAssets } from '../studio/postassets.mjs'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-post-assets-'))
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))
const at = { projectId: 'kitchen', postId: 'M01' }
const post = path.join(root, 'kitchen/posts/M01')
const assets = createPostAssets({ mediaRoot: root })
const file = (text: string) => Readable.from([Buffer.from(text)])
beforeEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
  fs.mkdirSync(post, { recursive: true })
})

test('没有素材就是空的，也不建文件夹', () => {
  assert.deepEqual(assets.read(at).items, [])
  assert.equal(fs.existsSync(path.join(post, 'assets')), false)
})

test('放进来：同名的换个名字，不盖旧的，也不留临时文件', async () => {
  await assets.add({ ...at, name: '评论.png' }, file('旧'))
  const { items } = await assets.add({ ...at, name: '评论.png' }, file('新'))
  assert.deepEqual(items.map((i) => [i.name, i.kind]), [['评论.png', 'image'], ['评论-2.png', 'image']].sort((a, b) => a[0].localeCompare(b[0], 'zh', { numeric: true })))
  assert.equal(fs.readFileSync(path.join(post, 'assets/评论.png'), 'utf8'), '旧')
  assert.equal(fs.readdirSync(path.join(post, 'assets')).length, 2)
})

test('不收别的类型、空文件和带路径的名字', async () => {
  await assert.rejects(assets.add({ ...at, name: 'a.html' }, file('x')), /图片、视频、声音/)
  await assert.rejects(assets.add({ ...at, name: '../a.png' }, file('x')), /文件名/)
  await assert.rejects(assets.add({ ...at, name: 'a.png' }, file('')), /空的/)
  await assert.rejects(assets.add({ projectId: '..', postId: 'M01', name: 'a.png' }, file('x')), /没有这条作品/)
  assert.deepEqual(assets.read(at).items, [])
})

test('说明：存、清空，坏了的文件不冲掉', async () => {
  await assets.add({ ...at, name: 'a.png' }, file('x'))
  assert.equal(assets.saveNote({ ...at, name: 'a.png', note: ' 开头\n用 ' }).items[0].note, '开头 用')
  assert.equal(assets.saveNote({ ...at, name: 'a.png', note: '' }).items[0].note, '')
  assert.throws(() => assets.saveNote({ ...at, name: 'b.png', note: 'x' }), /没有这个素材/)
  fs.writeFileSync(path.join(post, 'assets/notes.json'), '{ 坏了')
  assert.throws(() => assets.saveNote({ ...at, name: 'a.png', note: 'x' }), /格式不对/)
})

test('assets 是链接就不跟过去', async () => {
  const outside = path.join(root, 'outside')
  fs.mkdirSync(outside)
  fs.writeFileSync(path.join(outside, 'secret.png'), 'x')
  fs.symlinkSync(outside, path.join(post, 'assets'))
  assert.deepEqual(assets.read(at).items, [])
  await assert.rejects(assets.add({ ...at, name: 'a.png' }, file('x')), /链接/)
})
