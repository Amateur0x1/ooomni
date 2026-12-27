import { test } from 'vitest'
import assert from 'node:assert/strict'
import { canReadComments, directUrl, isPostPage } from '../extension/post-sync.js'

test('能直接打开的帖子才给网址，别的网站一律不开', () => {
  assert.equal(directUrl({ platform: 'bilibili', id: 'BV1xx411c7mD' } as any), 'https://www.bilibili.com/video/BV1xx411c7mD')
  assert.equal(directUrl({ platform: 'x', id: '1', url: 'https://x.com/me/status/1' }), 'https://x.com/me/status/1')
  for (const url of ['https://evil.com/p/1', 'javascript:1', '']) assert.equal(directUrl({ platform: 'instagram', id: '1', url }), '')
  assert.equal(directUrl({ platform: 'xhs', id: 'abc', url: '' }), '')
  assert.equal(canReadComments('wechat'), false)
})

test('认得出已经打开的那条帖子', () => {
  const dy = { platform: 'douyin', id: 'dy_1', title: '我用 AI 做了一本立体书' }
  assert.ok(isPostPage(dy, { url: 'https://www.douyin.com/video/73', title: '我用AI做了一本立体书 #AI - 抖音' }))
  assert.ok(!isPostPage(dy, { url: 'https://www.douyin.com/video/74', title: '别的视频 - 抖音' }))
  assert.ok(isPostPage({ platform: 'youtube', id: 'abc123' } as any, { url: 'https://www.youtube.com/watch?v=abc123' } as any))
  assert.ok(!isPostPage({ platform: 'xhs', id: 'n1' } as any, { url: 'https://evil.com/n1' } as any))
})
