// 创作专区：只看得到这条作品里、不属于平台的文件
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { countWorkFiles, createWorkFiles } from '../studio/workfiles.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-work-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const post = path.join(tmp, 'a/posts/M1')
for (const f of ['raw/draft.md', 'raw/film/frames/f10.jpg', 'raw/film/frames/f2.jpg', 'raw/film/run.sh', 'raw/node_modules/x.js', 'raw/.DS_Store', '成片/a#1.mp4', 'xhs/v.mp4', 'publish.json', '../M2/secret.txt']) {
  fs.mkdirSync(path.dirname(path.join(post, f)), { recursive: true })
  fs.writeFileSync(path.join(post, f), 'x')
}
fs.symlinkSync(path.join(tmp, 'a/posts/M2'), path.join(post, 'raw/link'))
const list = createWorkFiles({ mediaRoot: tmp })
const open = (dir: string, more?: Record<string, any>) => list({ projectId: 'a', postId: 'M1', dir, ...more })

test('最外层把 raw 和其他文件放一起，平台、隐藏文件和链接不出现', () => {
  const root = open('')
  assert.deepEqual(root.folders.map((f) => [f.path, f.count]).sort(), [['raw/film', 2], ['成片', 1]].sort())
  assert.deepEqual(root.files.map((f) => [f.path, f.kind]), [['raw/draft.md', 'text']])
  assert.match(root.folders.find((f) => f.name === '成片').clip, /a%231\.mp4$/)
  assert.equal(countWorkFiles(post), 3)
  assert.deepEqual(root.folders.find((f) => f.name === 'film').thumbs.map((t) => path.basename(t)), ['f2.jpg', 'f10.jpg'])
})

test('点进文件夹，网址里的特殊字符是转好的', () => {
  assert.deepEqual(open('raw/film').files.map((f) => f.kind), ['code'])
  assert.equal(open('成片').files[0].url, `/media/a/posts/M1/${encodeURIComponent('成片')}/a%231.mp4`)
})

test('走不出这条作品', () => {
  for (const dir of ['..', '../M2', 'raw/..', 'raw/../../M2', 'raw/link', 'raw//film', '/etc', 'xhs', 'raw/node_modules', 'nope', 'raw/draft.md', '..\\M2']) assert.throws(() => open(dir), undefined, dir)
  for (const more of [{ postId: '..' }, { postId: '' }, { projectId: '../a' }, { postId: 'M1/raw' }]) assert.throws(() => open('', more))
})
