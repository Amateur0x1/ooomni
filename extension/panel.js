// 侧边栏：抓数据的看板。读当前网页并抓进参考库（panel-catcher.js）；抓过的在 Studio 里看。
import { initCatcher } from './panel-catcher.js'
import { NAMES, PLATFORMS } from './panel-text.js'
import { platformOf } from './read-post.js'

const STUDIO = 'http://127.0.0.1:24900'
const HOME = {
  xhs: 'https://www.xiaohongshu.com/explore', douyin: 'https://www.douyin.com/', wechat: 'https://weixin.sogou.com/', bilibili: 'https://www.bilibili.com/',
  instagram: 'https://www.instagram.com/', youtube: 'https://www.youtube.com/', x: 'https://x.com/', pinterest: 'https://www.pinterest.com/',
}
const $ = (id) => document.getElementById(id)
const send = (message) =>
  new Promise((resolve) => chrome.runtime.sendMessage(message, (r) => resolve(chrome.runtime.lastError ? { ok: false, error: chrome.runtime.lastError.message } : r)))

/** 建一个元素。文字一律走 textContent，网页上读来的内容不会变成 HTML。 */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

/** 英文名两边留空格 */
const spaced = (name) => (/^[A-Za-z]/.test(name) ? ` ${name} ` : name)

let accountId = ''
let view = 'page' // page（当前网页）或平台
let pagePlatform = null // 当前网页是哪个平台

// ---------- Studio ----------

async function api(path) {
  const res = await fetch(`${STUDIO}${path}`, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`Studio 返回 ${res.status}`)
  return res.json()
}

/** 已经开着 Studio 就用那一页，没有才新开 */
async function openStudio(path = '') {
  const [tab] = await chrome.tabs.query({ url: [`${STUDIO}/*`], currentWindow: true })
  if (!tab) return chrome.tabs.create({ url: `${STUDIO}${path}` })
  await chrome.tabs.update(tab.id, { active: true, ...(path && { url: `${STUDIO}${path}` }) })
}
let retry = null
async function loadStudio() {
  clearTimeout(retry)
  let projects
  try {
    projects = (await api('/api/projects')).projects || []
  } catch {
    $('offline').hidden = false
    retry = setTimeout(loadStudio, 4000)
    return
  }
  $('offline').hidden = true
  const { panelAccount } = await chrome.storage.local.get('panelAccount')
  accountId = [accountId, panelAccount, projects[0]?.id].find((id) => projects.some((p) => p.id === id)) || ''
  $('account').replaceChildren(...projects.map((p) => new Option(p.name, p.id)))
  $('account').value = accountId
  render()
}

// ---------- 页签 ----------

function tab(id, label, icon) {
  const b = el('button', { type: 'button', className: 'tab', title: label, onclick: () => show(id) }, icon)
  b.setAttribute('role', 'tab')
  b.setAttribute('aria-label', label)
  b.dataset.id = id
  return b
}
function pageIcon() {
  const make = (name, attrs) => {
    const n = document.createElementNS('http://www.w3.org/2000/svg', name)
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
    return n
  }
  const svg = make('svg', { viewBox: '0 0 24 24' })
  svg.append(make('path', { d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7' }))
  return svg
}
$('tabs').replaceChildren(tab('page', '当前网页', pageIcon()), ...PLATFORMS.map((p) => tab(p, NAMES[p], el('img', { src: `icons/platforms/${p}.svg`, alt: '' }))))

function render() {
  for (const b of $('tabs').children) {
    b.setAttribute('aria-selected', String(b.dataset.id === view))
    b.tabIndex = b.dataset.id === view ? 0 : -1
  }
  // 看的平台不是当前网页，就不显示当前网页的内容，免得混在一起
  const here = view === 'page' || view === pagePlatform
  $('catchCard').hidden = !here
  $('otherSite').hidden = here
  if (!here)
    $('otherSite').replaceChildren(
      el('p', { className: 'hint', textContent: `打开一条${spaced(NAMES[view])}的帖子，就能抓它的内容和数据。` }),
      el('button', { type: 'button', className: 'btn full', textContent: view === 'wechat' ? '去搜公众号文章' : `打开${spaced(NAMES[view]).trimEnd()}`, onclick: () => chrome.tabs.create({ url: HOME[view] }) }),
    )
}
function show(id) {
  view = id
  render()
}
$('tabs').addEventListener('keydown', (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
  if (!step) return
  const ids = ['page', ...PLATFORMS]
  show(ids[(ids.indexOf(view) + step + ids.length) % ids.length])
  $('tabs').querySelector('[aria-selected="true"]').focus()
})

$('openStudioBtn').addEventListener('click', () => openStudio(accountId ? `/references/${encodeURIComponent(accountId)}` : '/references'))
$('account').addEventListener('change', () => {
  accountId = $('account').value
  chrome.storage.local.set({ panelAccount: accountId })
})

const catcher = initCatcher({ send, accountId: () => accountId })
chrome.runtime.onMessage.addListener((m) => {
  if (m?.type === 'CATCHER_JOB') catcher.renderJob(m.job)
})

// ---------- 跟着当前网页走 ----------

let windowId = null
let pageKey = ''
async function pageChanged() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab) return
  const key = `${tab.id} ${tab.url}`
  if (key === pageKey) return
  pageKey = key
  const p = platformOf(tab.url)
  if (p !== pagePlatform) {
    pagePlatform = p
    view = p || 'page'
  }
  render()
  await catcher.refresh()
  // 站内跳转时网址先变、内容后到，过一会儿再读一次
  setTimeout(() => key === pageKey && catcher.refresh(), 1800)
}
chrome.tabs.onActivated.addListener((info) => {
  if (windowId === null || info.windowId === windowId) pageChanged()
})
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (!tab.active || (windowId !== null && tab.windowId !== windowId)) return
  if (change.status === 'complete') pageKey = '' // 同一个网址刷新了，也要重读
  if (change.status === 'complete' || change.url) pageChanged()
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) loadStudio()
})

render()
chrome.windows.getCurrent().then((w) => {
  windowId = w.id
})
loadStudio()
pageChanged()
