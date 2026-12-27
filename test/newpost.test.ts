import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createPosts } from '../studio/newpost.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-newpost-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
let n = 0
function setup(items = [], posts = []) {
  const id = `a${n++}`
  fs.mkdirSync(path.join(tmp, id))
  for (const p of posts) fs.mkdirSync(path.join(tmp, id, 'posts', p), { recursive: true })
  const saved = []
  const renamed = []
  const schedule = { read: () => items, update: (_, change) => saved.push(change) }
  const make = (more) => createPosts({ mediaRoot: tmp, schedule, renameForecast: (...a) => renamed.push(a.slice(1)) })({ projectId: id, ...more })
  return { id, saved, renamed, schedule, make, draft: (p) => fs.readFileSync(path.join(tmp, id, 'posts', p, 'raw/draft.md'), 'utf8') }
}

test('空账号从 M01 开始，后面接着作品和排期里最大的号', () => {
  const a = setup()
  assert.equal(a.make({ title: ' 第一条\n作品 ', note: '想法' }), 'M01')
  assert.equal(a.draft('M01'), '# M01｜第一条 作品\n\n> 状态：制作中\n\n想法\n')
  assert.deepEqual([a.saved[0].item.id, a.saved[0].item.status, a.saved[0].item.date, a.saved[0].replace], ['M01', 'making', '', undefined])
  assert.equal(setup([{ id: 'M23', title: 'x' }, { id: 'idea-99', title: 'y' }], ['M20', '杂物']).make({ title: '新的' }), 'M24')
})

test('从选题开始：编过号的沿用，没编号的换成新号，日期和平台留着', () => {
  const items = [{ id: 'M18', title: '元旦', date: '2027-01-01', time: '12:00', kind: '应景', note: '旧想法', status: 'idea', platforms: ['xhs'] }, { id: 'idea-3', title: '油温', date: '', time: '18:00', note: '', status: 'idea' }]
  const a = setup(items, ['M17'])
  assert.equal(a.make({ from: 'M18' }), 'M18')
  assert.deepEqual(a.saved[0].item, { ...items[0], status: 'making' })
  assert.deepEqual(a.renamed, [])
  assert.equal(a.make({ from: 'idea-3', title: '油温三成热' }), 'M19')
  assert.deepEqual([a.saved[1].replace, a.saved[1].item.title, a.renamed], ['idea-3', '油温三成热', [['idea-3', 'M19']]])
})

test('不盖掉已有的作品，写错的不收，存排期失败就不留半个文件夹', () => {
  const a = setup([{ id: 'M05', title: '有了' }], ['M05'])
  fs.writeFileSync(path.join(tmp, a.id, 'posts/M05/keep.txt'), 'x')
  assert.throws(() => a.make({ from: 'M05' }), /已经有作品/)
  assert.ok(fs.existsSync(path.join(tmp, a.id, 'posts/M05/keep.txt')))
  assert.throws(() => a.make({ title: '  ' }))
  assert.throws(() => a.make({ title: 'x', from: 'idea-404' }))
  assert.throws(() => a.make({ projectId: '../x', title: 'x' }))
  a.schedule.update = () => { throw new Error('坏了') }
  assert.throws(() => a.make({ title: 'x' }), /坏了/)
  assert.deepEqual(fs.readdirSync(path.join(tmp, a.id, 'posts')), ['M05'])
})
