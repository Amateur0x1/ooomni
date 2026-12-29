import { test } from 'vitest'
import assert from 'node:assert/strict'
import { computeLuminanceFromPixels } from '../studio/src/lib/luminance'

test('纯暗图与纯亮图的明度基调与占比计算准确', () => {
  const dark = new Uint8ClampedArray(100 * 4)
  for (let i = 0; i < dark.length; i += 4) {
    dark[i] = 20
    dark[i + 1] = 20
    dark[i + 2] = 20
    dark[i + 3] = 255
  }
  const d = computeLuminanceFromPixels(dark)
  assert.equal(d.tone, '偏暗')
  assert.equal(d.darkPct, 100)
  assert.equal(d.contrastLevel, '偏平')

  const bright = new Uint8ClampedArray(100 * 4)
  for (let i = 0; i < bright.length; i += 4) {
    bright[i] = 240
    bright[i + 1] = 240
    bright[i + 2] = 240
    bright[i + 3] = 255
  }
  const b = computeLuminanceFromPixels(bright)
  assert.equal(b.tone, '偏亮')
  assert.equal(b.brightPct, 100)
})

test('高反差黑白图的对比度评级为强烈且三段分布准确', () => {
  const mixed = new Uint8ClampedArray(100 * 4)
  for (let p = 0; p < 100; p += 1) {
    const v = p < 50 ? 15 : 240
    mixed[p * 4] = v
    mixed[p * 4 + 1] = v
    mixed[p * 4 + 2] = v
    mixed[p * 4 + 3] = 255
  }
  const r = computeLuminanceFromPixels(mixed)
  assert.equal(r.tone, '均衡')
  assert.equal(r.contrastLevel, '强烈')
  assert.equal(r.darkPct, 50)
  assert.equal(r.brightPct, 50)
  assert.equal(r.histogram.length, 16)
})
