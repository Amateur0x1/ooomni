import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'

// 数据页的计算是 TypeScript 写的，转成 js 再测
const lib = path.join(import.meta.dirname, '../studio/src/lib')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-dashboard-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
for (const name of ['analytics', 'dashboard']) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(lib, `${name}.ts`), 'utf8'), { compilerOptions: { module: 'esnext', target: 'es2022' } })
  fs.writeFileSync(path.join(tmp, `${name}.mjs`), outputText.replaceAll('@/lib/analytics', './analytics.mjs'))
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
  assert.equal(r.unit, '月')
  assert.deepEqual(r.buckets.map((b) => [b.label, b.count, b.value]), [['3月', 2, 11], ['4月', 0, 0], ['5月', 0, 0], ['6月', 1, 7]])
})

test('跨度短按周分组，周一开始', () => {
  const r = publishBuckets([item('2026-12-13 23:00', 1), item('2026-12-14 00:30', 2)], 'views')
  assert.equal(r.unit, '周')
  assert.deepEqual(r.buckets.map((b) => [b.label, b.value]), [['12/7', 1], ['12/14', 2]])
})

test('认不出时间的单独数出来，没有数字的不算', () => {
  const r = publishBuckets([item('刚刚', 3), item('2026-12-14', null), item('2026-12-14', 2)], 'views')
  assert.equal(r.undated, 1)
  assert.deepEqual(r.buckets.map((b) => [b.count, b.value]), [[1, 2]])
})
