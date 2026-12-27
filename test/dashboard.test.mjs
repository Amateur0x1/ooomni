import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import { dailyGains, lastGain } from '../src/data/gains.mjs'

// 数据页的计算是 TypeScript 写的，转成 js 再测
const lib = path.join(import.meta.dirname, '../studio/src/lib')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-dashboard-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
for (const name of ['analytics', 'dashboard']) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(lib, `${name}.ts`), 'utf8'), { compilerOptions: { module: 'esnext', target: 'es2022' } })
  fs.writeFileSync(path.join(tmp, `${name}.mjs`), outputText.replaceAll('@/lib/analytics', './analytics.mjs').replaceAll('../../../src/data/gains.mjs', new URL('../src/data/gains.mjs', import.meta.url).href))
}
const { publishBuckets, totalTrend } = await import(pathToFileURL(path.join(tmp, 'dashboard.mjs')).href)

const at = (day, minute = 0) => new Date(Date.UTC(2026, 11, day, 9, minute)).toISOString()
const item = (publishTime, views) => ({ publishTime, metrics: { views } })

test('一次同步里各平台先后写入，只算一个点', () => {
  const xhs = [{ at: at(1, 0), value: 100 }, { at: at(2, 0), value: 150 }]
  const bili = [{ at: at(1, 2), value: 10 }, { at: at(2, 2), value: 30 }]
  assert.deepEqual(totalTrend([xhs, bili]).map((p) => p.value), [110, 180])
})

test('后来才连上的平台不会让合计看起来突然上涨', () => {
  const xhs = [{ at: at(1), value: 100 }, { at: at(2), value: 120 }, { at: at(3), value: 130 }]
  const late = [{ at: at(2, 1), value: 5000 }, { at: at(3, 1), value: 5010 }]
  assert.deepEqual(totalTrend([xhs, late]).map((p) => p.value), [5120, 5140])
})

test('没有数字的平台不影响合计；只同步过一次就是一个点', () => {
  assert.deepEqual(totalTrend([[], [{ at: at(1), value: 7 }]]).map((p) => p.value), [7])
  assert.deepEqual(totalTrend([[], []]), [])
})

test('跨度长按月分组，中间没发的月份留着', () => {
  const r = publishBuckets([item('2026-03-02 10:00', 5), item('2026-03-20', 6), item('2026年06月01日 08:00', 7)], 'views')
  assert.equal(r.unit, 'month')
  assert.deepEqual(r.buckets.map((b) => [b.label, b.detail || b.empty, b.value]), [['3月', '2 条作品', 11], ['4月', '没有发布', 0], ['5月', '没有发布', 0], ['6月', '1 条作品', 7]])
})

test('跨度短按周分组，周一开始', () => {
  const r = publishBuckets([item('2026-12-13 23:00', 1), item('2026-12-14 00:30', 2)], 'views')
  assert.equal(r.unit, 'week')
  assert.deepEqual(r.buckets.map((b) => [b.label, b.value]), [['12/7', 1], ['12/14', 2]])
})

test('认不出时间的单独数出来，没有数字的不算', () => {
  const r = publishBuckets([item('刚刚', 3), item('2026-12-14', null), item('2026-12-14', 2)], 'views')
  assert.equal(r.undated, 1)
  assert.deepEqual(r.buckets.map((b) => [b.detail, b.value]), [['1 条作品', 2]])
})

test('可以按日分组，最多看最近 30 天', () => {
  const items = [item('2026-10-01', 9), item('2026-12-12 08:00', 1), item('2026-12-14 21:00', 2)]
  const r = publishBuckets(items, 'views', 'day')
  assert.equal(r.buckets.length, 30)
  assert.equal(r.cut, true)
  assert.deepEqual(r.buckets.slice(-3).map((b) => [b.label, b.value, b.empty]), [['12/12', 1, undefined], ['12/13', 0, '没有发布'], ['12/14', 2, undefined]])
})

const local = (day, hour = 12) => new Date(2026, 11, day, hour).toISOString()
const points = (...list) => list.map(([day, value, hour]) => ({ at: local(day, hour), value }))

test('每天新增：同一天同步两次加在一起，没同步的那天不当成 0', () => {
  const r = dailyGains([{ syncs: [local(1), local(2, 9), local(2), local(4)], items: [{ published: 1, points: points([1, 10], [2, 14, 9], [2, 15], [4, 30]) }] }])
  assert.deepEqual(r.map((b) => [b.label, b.value, b.empty, b.name]), [
    ['12/2', 5, undefined, '12/2'],
    ['12/3', 0, '这天没有同步', '12/3'],
    ['12/4', 15, undefined, '12/3 到 12/4 的合计'],
  ])
})

test('每天新增：新发的全算，旧作品刚读到或被挤出列表都不算', () => {
  const platform = {
    syncs: [local(1), local(2)],
    items: [
      { published: new Date(2026, 11, 2).getTime(), points: points([2, 40]) }, // 新发的
      { published: new Date(2026, 5, 1).getTime(), points: points([2, 900]) }, // 半年前发的，这次才读到
      { published: 0, points: points([1, 5000]) }, // 这次不在列表里了
    ],
  }
  assert.deepEqual(dailyGains([platform]).map((b) => b.value), [40])
  assert.equal(lastGain(platform), 40)
})

test('只同步过一次，算不出每天新增', () => {
  assert.deepEqual(dailyGains([{ syncs: [local(1)], items: [{ published: 0, points: points([1, 5]) }] }]), [])
})

test('最近一次同步没有能比的作品时，不显示变化', () => {
  assert.equal(lastGain({ syncs: [local(1)], items: [{ published: 0, points: points([1, 5]) }] }), null)
})
