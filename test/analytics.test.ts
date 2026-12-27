import { test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createAnalytics } from '../studio/analytics.mjs'
import { parseSkill } from '../studio/skills.mjs'

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-analytics-'))
  for (const [id, name] of [['a', '甲'], ['b', '乙']]) {
    fs.mkdirSync(path.join(root, id))
    fs.writeFileSync(path.join(root, id, 'account.json'), JSON.stringify({ name, project: 'p' }))
  }
  return { root, api: createAnalytics({ mediaRoot: root, matchPosts: () => () => null }) }
}
const me = { id: 'u1', name: '甲的号', followers: 10 }
const pay = (platform, account, items, syncedAt) => ({ syncedAt, platforms: { [platform]: { account, scrapedAt: syncedAt, items, sourceUrl: 'https://mp.weixin.qq.com/x?token=SECRET' } } })
const item = (id, views, extra = {}) => ({ id, title: id, url: '', metrics: { views, likes: null, ...extra } })
const T = (d) => `2026-12-0${d}T00:00:00.000Z`

test('没绑过的先等确认，确认后才算数', () => {
  const { root, api } = setup()
  assert.deepEqual(api.save('a', pay('xhs', me, [item('n1', 5)], T(1))).waiting, { xhs: '甲的号' })
  let d = api.read('a')
  assert.deepEqual([Object.keys(d.platforms), d.pending.xhs.count], [[], 1])
  api.confirm('a', 'xhs')
  d = api.read('a')
  assert.equal(d.platforms.xhs.items[0].metrics.views, 5)
  assert.equal(d.bindings.xhs.name, '甲的号')
  assert.deepEqual(d.pending, {})
  const acc = JSON.parse(fs.readFileSync(path.join(root, 'a/account.json'), 'utf8'))
  assert.deepEqual([acc.name, acc.project], ['甲', 'p'])
})

test('登录的是别的号就不记，别的账号绑过的也不能再绑', () => {
  const { api } = setup()
  api.save('a', pay('xhs', me, [item('n1', 5)], T(1)))
  api.confirm('a', 'xhs')
  assert.match(api.save('a', pay('xhs', { id: 'u2', name: '丙' }, [item('z', 9)], T(2))).rejected.xhs, /丙.*甲的号/)
  assert.match(api.save('b', pay('xhs', me, [item('n1', 5)], T(2))).rejected.xhs, /甲/)
  assert.equal(api.read('a').platforms.xhs.items[0].id, 'n1')
  assert.deepEqual(api.read('b').pending, {})
})

test('没读到是哪个号要再确认，确认不会冲掉原来的绑定', () => {
  const { api } = setup()
  api.save('a', pay('xhs', me, [item('n1', 5)], T(1)))
  api.confirm('a', 'xhs')
  assert.deepEqual(api.save('a', pay('xhs', null, [item('n1', 8)], T(2))).waiting, { xhs: null })
  assert.equal(api.read('a').platforms.xhs.items[0].metrics.views, 5)
  api.confirm('a', 'xhs')
  const d = api.read('a')
  assert.deepEqual([d.bindings.xhs.id, d.platforms.xhs.items[0].metrics.views], ['u1', 8])
})

test('只同步一个平台不会动别的，趋势按时间来，空数字不当 0', () => {
  const { api } = setup()
  api.save('a', pay('xhs', me, [item('n1', 5), item('n2', null)], T(1)))
  api.confirm('a', 'xhs')
  api.save('a', pay('x', { id: 'h' }, [item('t', 3)], T(2)))
  api.confirm('a', 'x')
  api.save('a', pay('xhs', me, [item('n1', 50), item('n2', 1)], T(3)))
  const d = api.read('a')
  assert.deepEqual(Object.keys(d.platforms).sort(), ['x', 'xhs'])
  assert.deepEqual(d.trends.xhs.map((p) => [p.views, p.likes, p.followers]), [[5, null, 10], [51, null, 10]])
  assert.deepEqual(d.itemTrends['xhs:n1'].map((p) => p.views), [5, 50])
})

test('单帖评论和数字：补空缺，不会被旧的盖住；解绑后隐藏，绑回来还在', () => {
  const { root, api } = setup()
  api.save('a', pay('xhs', me, [item('n1', 5)], T(1)))
  api.confirm('a', 'xhs')
  assert.throws(() => api.savePost('a', { platform: 'xhs', itemId: '别人的', comments: [] } as any), /没有这条/)
  api.savePost('a', { platform: 'xhs', itemId: 'n1', url: 'javascript:alert(1)', metrics: { likes: 7, views: 6 }, comments: [{ author: '某人', text: '好看', likes: 2 }, { text: ' ' }] } as any)
  let it = api.read('a').platforms.xhs.items[0]
  assert.deepEqual([it.metrics.likes, it.metrics.views, it.comments.length, it.url], [7, 6, 1, ''])
  api.savePost('a', { platform: 'xhs', itemId: 'n1', metrics: {}, comments: null } as any)
  assert.equal(api.read('a').platforms.xhs.items[0].comments.length, 1)
  api.link('a', 'xhs', 'n1', 'M06')
  assert.equal(api.read('a').platforms.xhs.items[0].postId, 'M06')
  api.unbind('a', 'xhs')
  assert.deepEqual(api.read('a').platforms, {})
  api.save('a', pay('xhs', me, [item('n1', 9)], T(4)))
  api.confirm('a', 'xhs')
  assert.equal(api.read('a').trends.xhs.length, 2)
  const all = (fs.readdirSync(path.join(root, 'a/analytics'), { recursive: true }) as string[]).filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(path.join(root, 'a/analytics', f), 'utf8')).join('')
  assert.ok(!all.includes('SECRET'))
})

test('账号名和平台名不能跑出文件夹', () => {
  const { api } = setup()
  assert.throws(() => api.read('../a'), /不存在/)
  assert.throws(() => api.confirm('a', '__proto__'), /不支持/)
})

test('SKILL.md 的 metadata 标签', () => {
  const s = parseSkill('---\nname: x\ndescription: >-\n  一行\n  两行\nmetadata:\n  title: 立体书\n  platforms: 小红书, 抖音\n---\n# 正文')
  assert.deepEqual([s.fields.description, s.metadata.title, s.metadata.platforms, s.body], ['一行 两行', '立体书', '小红书, 抖音', '# 正文'])
})
