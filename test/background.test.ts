// 插件后台：旧的 token 会清掉；发布前先开许可；别的网页不能发起发布。
import { test } from 'vitest'
import assert from 'node:assert/strict'

const KEY = 'omni_analytics_latest_v1'
const store = { [KEY]: { platforms: { wechat: { sourceUrl: 'https://mp.weixin.qq.com/a?token=OLD' } } } }
const area = { get: async (k) => (typeof k === 'string' ? { [k]: store[k] } : {}), set: async (o) => void Object.assign(store, o), remove: async () => {} }
let installed
const injected = []
const listeners = []
const ev = { addListener() {}, removeListener() {}, hasListener: () => false }
const tab = { id: 9, status: 'complete', url: 'https://creator.xiaohongshu.com/publish/publish?source=official' }
const log = []
globalThis.chrome = {
  runtime: { id: 't', onInstalled: { addListener: (f) => (installed = f) }, onMessage: { addListener: (f) => listeners.push(f) }, onConnect: ev, sendMessage: async () => {}, getPlatformInfo() {} },
  storage: { local: area, session: { get: async () => ({}), set: async () => {} } },
  webRequest: { onResponseStarted: ev },
  scripting: { executeScript: async (o) => injected.push(o) },
  permissions: { onAdded: ev },
  declarativeNetRequest: { updateSessionRules: async () => {} },
  tabs: {
    onRemoved: ev, onUpdated: ev,
    query: async () => [], create: async () => tab, get: async () => tab, update: async () => tab, remove: async () => {},
    sendMessage: (id, msg, cb) => {
      if (id === 9) log.push(msg.type)
      cb?.({ ok: true })
      return Promise.resolve({ ok: true })
    },
  },
}
globalThis.fetch = async (url, opts) => {
  log.push([String(url), JSON.parse(opts.body)])
  return new Response('{}')
}
await import('../extension/background.js')
const send = (msg: any, sender: any): Promise<any> => new Promise((resolve) => listeners.forEach((f) => f(msg, sender, resolve)))
const url = 'http://127.0.0.1:24900/media/a.mp4'
const start = { type: 'START_PUBLISH', payload: { platform: 'xhs', files: [{ url, name: 'a.mp4' }], coverFile: { url: `${url}.jpg`, name: 'c.jpg' } } }

test('旧版存下的公众号 token 被清掉', async () => {
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(store[KEY].platforms.wechat.sourceUrl, 'https://mp.weixin.qq.com/a')
})

test('平台页面不能自己发起发布', async () => {
  assert.equal((await send(start, { url: tab.url, tab })).ok, false)
})

test('从 Studio 发布：先开许可，再通知平台页面', async () => {
  assert.equal((await send(start, { url: 'http://127.0.0.1:24900/projects', tab: { id: 1 } })).ok, true)
  for (let i = 0; i < 80 && !log.includes('CREATOR_RUN_PUBLISH_TASK'); i++) await new Promise((r) => setTimeout(r, 50))
  const grant = log.findIndex((l) => l[0]?.endsWith?.('/api/publish-grant'))
  assert.ok(grant >= 0 && grant < log.indexOf('CREATOR_RUN_PUBLISH_TASK'), JSON.stringify(log))
  assert.deepEqual(log[grant][1], { origin: 'https://creator.xiaohongshu.com', urls: [url, `${url}.jpg`] })
})

test('平台页面不能自己发起数据同步，没选账号也不行', async () => {
  const post = { projectId: 'a', platform: 'xhs', id: 'n1' }
  assert.equal((await send({ type: 'START_POST_SYNC', payload: post }, { url: tab.url, tab })).ok, false)
  assert.equal((await send({ type: 'START_ANALYTICS_SYNC', payload: { projectId: 'a' } }, { url: tab.url, tab })).ok, false)
  assert.match((await send({ type: 'START_ANALYTICS_SYNC', payload: {} }, { url: 'chrome-extension://t/panel.html' })).error, /账号/)
})

test('装好时，已经开着的 Studio 页面不用刷新就能连上', async () => {
  ;(globalThis as any).chrome.tabs.query = async ({ url }: any) => (url.every((u: string) => /^http:\/\/(127\.0\.0\.1|localhost):24900\/\*$/.test(u)) ? [{ id: 3 }] : [])
  await installed()
  assert.deepEqual(injected, [{ target: { tabId: 3 }, files: ['content-studio.js'] }])
})

test('创建抖音合集：非授权来源与非法封面地址被拦截，合法请求能打开新建合集页', async () => {
  assert.equal(
    (await send({ type: 'CREATE_DOUYIN_COLLECTION', payload: { name: '测试合集' } }, { url: 'https://evil.example', tab: { id: 99 } })).ok,
    false,
  )
  assert.equal(
    (await send(
      { type: 'CREATE_DOUYIN_COLLECTION', payload: { name: '测试合集', coverFile: { url: 'https://evil.example/a.jpg' } } },
      { url: 'http://127.0.0.1:24900/projects', tab: { id: 1 } },
    )).ok,
    false,
  )
  const createdUrls: string[] = []
  ;(globalThis as any).chrome.tabs.create = async (opts: any) => {
    createdUrls.push(opts.url)
    return { id: 9, status: 'complete', url: opts.url }
  }
  const res = await send(
    { type: 'CREATE_DOUYIN_COLLECTION', payload: { name: '独立开发日记', desc: '记录日常', coverFile: { url: `${url}.jpg`, name: 'c.jpg' } } },
    { url: 'http://127.0.0.1:24900/projects', tab: { id: 1 } },
  )
  assert.equal(res.ok, true)
  assert.ok(createdUrls.some((u) => u.includes('/creator-micro/content/collection/create')), JSON.stringify(createdUrls))
  assert.ok(log.includes('CREATOR_CREATE_DOUYIN_COLLECTION'), JSON.stringify(log))
})
