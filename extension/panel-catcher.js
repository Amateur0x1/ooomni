// 侧边栏上半部分：读当前网页，挑好了就抓进参考库
import { formatCount, NAMES, STATS } from './panel-text.js'

const ALL_SITES = { origins: ['<all_urls>'] }
const $ = (id) => document.getElementById(id)
const size = (n) => (!n ? '' : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`)

let env = null
let send = null
let state = null // { page, media, images }
let running = false

function show(id, on) {
  $(id).hidden = !on
}
function note(text, warn) {
  $('catchMsg').textContent = text || ''
  $('catchMsg').classList.toggle('warn-text', Boolean(warn))
}

function row(choice, index, list) {
  const label = document.createElement('label')
  label.className = list === 'images' ? 'catch-img' : 'catch-media-card'
  const box = document.createElement('input')
  box.type = 'checkbox'
  box.checked = Boolean(choice.checked)
  box.dataset.list = list
  box.dataset.index = index
  box.addEventListener('change', updateButton)
  label.append(box)
  if (choice.thumb) {
    const img = document.createElement('img')
    img.src = choice.thumb
    img.title = choice.label
    img.referrerPolicy = 'no-referrer'
    img.loading = 'lazy'
    label.append(img)
  } else {
    const preview = document.createElement('div')
    preview.className = 'catch-media-thumb'
    const posterUrl = choice.kind === 'video' ? state?.page?.poster : ''
    if (posterUrl) {
      const img = document.createElement('img')
      img.src = posterUrl
      img.alt = ''
      img.referrerPolicy = 'no-referrer'
      preview.append(img)
    }
    const badge = document.createElement('span')
    badge.className = 'catch-media-badge'
    badge.textContent = choice.kind === 'audio' ? '♪' : '▶'
    preview.append(badge)

    const info = document.createElement('div')
    info.className = 'catch-media-info'
    const text = document.createElement('span')
    text.className = 'catch-name'
    text.textContent = choice.label
    text.title = choice.parts.map((p) => p.url).join('\n')
    const meta = document.createElement('span')
    meta.className = 'catch-size'
    meta.textContent = [size(choice.size), choice.playing ? '当前播放' : ''].filter(Boolean).join(' · ') || (choice.kind === 'audio' ? '音频轨' : '视频文件')
    info.append(text, meta)
    label.append(preview, info)
  }
  return label
}

const picked = () => [...document.querySelectorAll('#catchCard input[data-list]:checked')].map((b) => state[b.dataset.list][b.dataset.index])

function updateButton() {
  const n = picked().length
  $('catchSaveBtn').textContent = n ? `抓下来（${n} 个文件）` : state?.page.stats ? '只抓文字和数据' : '只存链接和封面'
  $('catchSaveBtn').disabled = running
}

function renderJob(job) {
  running = job?.status === 'running'
  show('catchCancelBtn', running)
  show('catchProgress', running)
  if (!job) return updateButton()
  if (running) {
    const pct = job.total ? Math.min(100, Math.round((job.loaded / job.total) * 100)) : 0
    $('catchBar').style.width = `${pct || 5}%`
    note(`${job.message}${job.loaded ? ` · ${size(job.loaded)}${job.total ? ` / ${size(job.total)}` : ''}` : ''}`)
  } else {
    const warnings = job.result?.warnings || []
    note([job.message, ...warnings].join('\n'), job.status === 'error' || warnings.length > 0)
  }
  updateButton()
}

function renderPost(page) {
  $('catchFrom').textContent = [NAMES[page.platform] || page.source, page.author, page.date].filter(Boolean).join(' · ')
  const known = STATS.filter(([key]) => page.stats?.[key] != null)
  $('catchStats').replaceChildren(
    ...known.map(([key, label]) => {
      const box = document.createElement('div')
      const dt = document.createElement('dt')
      const dd = document.createElement('dd')
      dt.textContent = label
      dd.textContent = formatCount(page.stats[key])
      box.append(dt, dd)
      return box
    }),
  )
  show('catchStats', known.length > 0)
  $('catchText').textContent = page.text || ''
  show('catchText', Boolean(page.text))
}

// 切网页很快时，只认最后一次；同一网页重读时，留住已经勾选和改过的
let turn = 0
let shownUrl = ''
let shownTitle = ''
async function refresh() {
  const mine = ++turn
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (mine !== turn) return
  if (!/^https?:/.test(tab?.url || '') || /^https?:\/\/(127\.0\.0\.1|localhost):24900/.test(tab.url)) {
    show('catchBody', false)
    show('catchGrant', false)
    shownUrl = ''
    if (!running) note('打开一条想学的帖子，这里会读出它的作者、正文、数据和图片、视频。')
    return
  }
  if (!(await chrome.permissions.contains(ALL_SITES))) {
    show('catchBody', false)
    show('catchGrant', true)
    note('要先允许插件看到网页里加载的媒体。只在你的浏览器里用，不上传任何东西。')
    return
  }
  show('catchGrant', false)
  const list = await send({ type: 'CATCHER_LIST', tabId: tab.id })
  if (mine !== turn) return
  if (!list?.ok) {
    show('catchBody', false)
    shownUrl = ''
    note(`读不到这个网页：${list?.error || '未知错误'}`, true)
    return
  }
  const same = shownUrl === list.page.url
  if (same) {
    const urlOf = (c) => c.parts[0]?.url
    const before = new Map(['media', 'images'].flatMap((k) => state[k].map((c, i) => [urlOf(c), document.querySelector(`#catchCard input[data-list="${k}"][data-index="${i}"]`)?.checked])))
    for (const c of [...list.media, ...list.images]) if (before.has(urlOf(c))) c.checked = before.get(urlOf(c))
  }
  shownUrl = list.page.url
  state = list
  if (list.page.notPost) {
    show('catchBody', false)
    if (!running) {
      const name = NAMES[list.page.platform] || list.page.source || '当前平台'
      note(`正在浏览 ${name} 列表页。点开一条具体的帖子或视频，就能自动提取它的标题、作者、正文、数据和配图/视频。`)
    }
    return
  }
  show('catchBody', true)
  // 站内跳转时标题会晚一点才换，没手动改过就跟着更新
  if (!same || $('catchTitle').value === shownTitle) $('catchTitle').value = list.page.title
  if (!same) $('catchNotes').value = ''
  shownTitle = list.page.title
  renderPost(list.page)
  $('catchMedia').replaceChildren(...list.media.map((c, i) => row(c, i, 'media')))
  $('catchImages').replaceChildren(...list.images.map((c, i) => row(c, i, 'images')))
  if (running) return updateButton()
  if (!list.studio) note('Ooomni 没有打开，先启动它再抓。', true)
  else if (list.already) note(`这条已经抓过：${list.already}。再抓会另存一份。`)
  else if (!list.media.length && list.page.hasVideo) note('还没抓到视频。刷新网页、播放几秒，再点「重新读取」。')
  else if (list.page.list) note('勾上想要的图，会存成一条参考。点开单张图再抓，能抓到大图和说明。')
  else if (list.media.length > 1 && list.media.some((c) => c.kind === 'audio')) note('如需下载带声音的视频，请勾选对应的视频和声音，会自动合并。')
  else if (list.media.length > 0 || list.images.length > 0) note('按需勾选要下载的视频或图片；不勾选可直接只存文字和数据。')
  else note('')
  updateButton()
}

$('catchGrantBtn').addEventListener('click', async () => {
  if (await chrome.permissions.request(ALL_SITES)) {
    show('catchGrant', false)
    note('已允许。刷新网页、播放几秒，再点「重新读取」。')
  }
})
$('catchSaveBtn').addEventListener('click', async () => {
  running = true
  updateButton()
  const resp = await send({
    type: 'CATCHER_SAVE',
    payload: { page: state.page, choices: picked(), title: $('catchTitle').value.trim() || state.page.title, notes: $('catchNotes').value.trim() || (state.page.text ? '' : state.page.description), projects: env.accountId() ? [env.accountId()] : [] },
  })
  if (!resp?.ok) renderJob({ status: 'error', message: resp?.error || '没有开始' })
})
$('catchCancelBtn').addEventListener('click', () => send({ type: 'CATCHER_CANCEL' }))
$('catchRefresh').addEventListener('click', refresh)

// 网页又加载了新的媒体，就跟着补上
let more = null
let seen = ''
chrome.storage.session.onChanged.addListener(async (changes) => {
  if (!changes.catcher_found || $('catchCard').hidden) return
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const key = `${tab?.id} ${changes.catcher_found.newValue?.[tab?.id]?.length || 0}`
  if (key === seen) return
  seen = key
  clearTimeout(more)
  more = setTimeout(refresh, 1200)
})

/** env：{ send, accountId } 由 panel.js 给 */
export function initCatcher(given) {
  env = given
  send = given.send
  send({ type: 'CATCHER_JOB_STATUS' }).then((last) => {
    if (last?.job?.status === 'running') renderJob(last.job)
  })
  return { refresh, renderJob }
}
