import { PLATFORM_CONFIGS, getPlatformSelectors } from './selectors.js'
import './catcher.js'
import { canReadComments, readPost } from './post-sync.js'

const ALLOWED_MEDIA_PREFIXES = ['http://127.0.0.1:24900/', 'http://localhost:24900/']
const STUDIO_API_BASE = 'http://127.0.0.1:24900'
const ANALYTICS_STORAGE_KEY = 'omni_analytics_latest_v1'
const STREAM_CHUNK_BYTES = 1024 * 1024 // 1 MB per chunk -> constant low memory for 1GB~2GB files

let currentTask = null
let activeAbortController = null
let currentAnalyticsTask = null
let analyticsAbortFlag = false

// 点工具栏图标就打开侧边栏
chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {})

// 装插件时 Studio 往往已经开着：直接接上那些页面，不用用户刷新
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ['http://127.0.0.1:24900/*', 'http://localhost:24900/*'] })
  for (const tab of tabs) chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content-studio.js'] }).catch(() => {})
})

// 0.8.0 及更早的版本会把公众号网址连同 token 存下来，这里清掉
chrome.storage.local.get(ANALYTICS_STORAGE_KEY).then((stored) => {
  const latest = stored?.[ANALYTICS_STORAGE_KEY]
  let dirty = false
  for (const p of Object.values(latest?.platforms || {})) {
    if (/[?#]/.test(p?.sourceUrl || '')) {
      p.sourceUrl = p.sourceUrl.split(/[?#]/)[0]
      dirty = true
    }
  }
  if (dirty) return chrome.storage.local.set({ [ANALYTICS_STORAGE_KEY]: latest })
}).catch(() => {})

const ALL_PLATFORMS = ['xhs', 'douyin', 'bilibili', 'wechat', 'instagram', 'youtube', 'x']

function normalizePlatform(raw) {
  const s = String(raw || '').toLowerCase().trim()
  if (s === 'douyin' || s === 'dy') return 'douyin'
  if (s === 'bilibili' || s === 'bili' || s === 'b站') return 'bilibili'
  if (s === 'wechat' || s === 'weixin' || s === 'wx' || s === 'mp' || s === '公众号') return 'wechat'
  if (s === 'instagram' || s === 'ig') return 'instagram'
  if (s === 'youtube' || s === 'yt') return 'youtube'
  if (s === 'x' || s === 'twitter') return 'x'
  return 'xhs'
}

function getPlatformConfig(platform) {
  return PLATFORM_CONFIGS[normalizePlatform(platform)] || PLATFORM_CONFIGS.xhs
}

function getTargetPublishUrl(platform, mode) {
  const cfg = getPlatformConfig(platform)
  if (mode === 'image' && cfg.imagePublishUrl) return cfg.imagePublishUrl
  return cfg.publishUrl
}

function createInitialTask(payload, studioTabId) {
  const platform = normalizePlatform(payload.platform)
  const cfg = getPlatformConfig(platform)
  return {
    id: `task_${Date.now()}`,
    platform,
    platformName: cfg.name,
    status: 'opening_target', // idle | opening_target | checking_login | login_required | streaming_opfs | injecting_files | filling_copy | ready_for_human | error | cancelled
    message: `正在打开${cfg.name}创作者中心…`,
    mode: payload.mode === 'image' ? 'image' : 'video',
    title: payload.title || '',
    body: payload.body || '',
    bodyHtml: payload.bodyHtml || '',
    hashtags: Array.isArray(payload.hashtags) ? payload.hashtags : [],
    coverFile: payload.coverFile || null,
    coverFileLandscape: payload.coverFileLandscape || null,
    meta: payload.meta || {},
    files: Array.isArray(payload.files) ? payload.files : [],
    projectId: payload.projectId || '',
    postId: payload.postId || '',
    studioTabId,
    targetTabId: null,
    progress: {
      fileIndex: 0,
      fileCount: Array.isArray(payload.files) ? payload.files.length : 0,
      fileName: '',
      loadedBytes: 0,
      totalBytes: 0,
      percent: 0,
      channel: '',
    },
    warnings: [],
    updatedAt: Date.now(),
  }
}

async function broadcastStatus() {
  const snapshot = currentTask ? { ...currentTask, updatedAt: Date.now() } : null
  if (currentTask) currentTask.updatedAt = snapshot.updatedAt

  try {
    const studioTabs = await chrome.tabs.query({
      url: ['http://127.0.0.1:24900/*', 'http://localhost:24900/*'],
    })
    for (const tab of studioTabs) {
      if (tab.id != null) {
        chrome.tabs.sendMessage(tab.id, { type: 'TASK_STATUS_UPDATE', task: snapshot }).catch(() => {})
      }
    }
  } catch {
    // ignore
  }

  chrome.runtime.sendMessage({ type: 'TASK_STATUS_UPDATE', task: snapshot }).catch(() => {})
}

function updateTask(patch) {
  if (!currentTask) return
  currentTask = {
    ...currentTask,
    ...patch,
    progress: patch.progress ? { ...currentTask.progress, ...patch.progress } : currentTask.progress,
    updatedAt: Date.now(),
  }
  broadcastStatus()
}

function isAllowedMediaUrl(url) {
  return typeof url === 'string' && ALLOWED_MEDIA_PREFIXES.some((p) => url.startsWith(p))
}

async function findExistingWechatToken() {
  try {
    const tabs = await chrome.tabs.query({ url: ['https://mp.weixin.qq.com/*'] })
    for (const t of tabs) {
      if (!t.url) continue
      const token = new URL(t.url).searchParams.get('token')
      if (token) return token
    }
  } catch {
    // ignore
  }
  return null
}

async function findOrCreateCreatorTab(platform, mode) {
  const cfg = getPlatformConfig(platform)
  if (platform === 'wechat') {
    const token = await findExistingWechatToken()
    const url = token
      ? `https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77&createType=0&token=${encodeURIComponent(token)}&lang=zh_CN`
      : cfg.publishUrl
    return chrome.tabs.create({ url, active: true })
  }
  const targetUrl = getTargetPublishUrl(platform, mode)
  const existing = await chrome.tabs.query({ url: [cfg.originPattern] })
  const publishTab = existing.find((t) => (t.url || '').includes(cfg.publishUrlMatch))
  if (publishTab && publishTab.id != null) {
    // For Douyin image mode, navigate explicitly if tab isn't already on default-tab=3
    if (platform === 'douyin' && mode === 'image' && !(publishTab.url || '').includes('default-tab=3')) {
      await chrome.tabs.update(publishTab.id, { url: targetUrl, active: true })
    } else {
      await chrome.tabs.update(publishTab.id, { active: true })
    }
    if (publishTab.windowId != null) {
      await chrome.windows.update(publishTab.windowId, { focused: true }).catch(() => {})
    }
    return publishTab
  }

  return chrome.tabs.create({ url: targetUrl, active: true })
}

async function waitForTabComplete(tabId, timeoutMs = 25000) {
  const tab = await chrome.tabs.get(tabId)
  if (tab.status === 'complete') return

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated)
      reject(new Error('等待创作者中心页面加载超时'))
    }, timeoutMs)

    function onUpdated(updatedTabId, info) {
      if (updatedTabId === tabId && info.status === 'complete') {
        clearTimeout(timer)
        chrome.tabs.onUpdated.removeListener(onUpdated)
        resolve()
      }
    }

    chrome.tabs.onUpdated.addListener(onUpdated)
  })
}

async function sendToTabWithRetry(tabId, message, retries = 14, delayMs = 500) {
  for (let i = 0; i < retries; i += 1) {
    try {
      return await chrome.tabs.sendMessage(tabId, message)
    } catch (err) {
      if (i === retries - 1) throw err
      await new Promise((r) => setTimeout(r, delayMs))
    }
  }
}

/** 让平台页面临时能从 Studio 读这次要发的文件。开不了也不要紧，会改走插件后台传。 */
async function grantPublishFiles(task) {
  try {
    const tab = await chrome.tabs.get(task.targetTabId)
    const urls = [...task.files, task.coverFile, task.coverFileLandscape].map((f) => f?.url).filter(Boolean)
    await fetch(`${STUDIO_API_BASE}/api/publish-grant`, {
      method: 'POST',
      body: JSON.stringify({ origin: new URL(tab.url).origin, urls }),
    })
  } catch {
    // 走后台通道
  }
}

async function dispatchTaskToCreatorTab() {
  if (!currentTask || currentTask.targetTabId == null) return
  const cfg = getPlatformConfig(currentTask.platform)
  const selectors = await getPlatformSelectors(currentTask.platform)

  updateTask({
    status: 'checking_login',
    message: `正在检测${cfg.name}创作者中心登录状态…`,
  })

  await grantPublishFiles(currentTask)
  if (!currentTask) return

  try {
    const resp = await sendToTabWithRetry(currentTask.targetTabId, {
      type: 'CREATOR_RUN_PUBLISH_TASK',
      task: {
        id: currentTask.id,
        platform: currentTask.platform,
        platformName: cfg.name,
        maxTitleLength: cfg.maxTitleLength,
        accentColor: cfg.accentColor,
        mode: currentTask.mode,
        title: currentTask.title,
        body: currentTask.body,
        bodyHtml: currentTask.bodyHtml || '',
        hashtags: currentTask.hashtags || [],
        coverFile: currentTask.coverFile || null,
        coverFileLandscape: currentTask.coverFileLandscape || null,
        meta: currentTask.meta || {},
        files: currentTask.files,
      },
      selectors,
    })

    if (!resp?.ok && resp?.error) {
      updateTask({ status: 'error', message: resp.error })
    }
  } catch (err) {
    updateTask({
      status: 'error',
      message: `无法连接${cfg.name}页面脚本：${err?.message || err}（请刷新发布页后重试）`,
    })
  }
}

function uint8ToBase64(bytes) {
  let binary = ''
  const step = 0x8000
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step))
  }
  return btoa(binary)
}

// Background no-CORS chunked streaming channel into OPFS with strict backpressure
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'omni-opfs-stream') return

  let ackResolver = null
  let disconnected = false

  port.onDisconnect.addListener(() => {
    disconnected = true
    if (activeAbortController) {
      activeAbortController.abort()
      activeAbortController = null
    }
    if (ackResolver) {
      ackResolver(false)
      ackResolver = null
    }
  })

  port.onMessage.addListener(async (msg) => {
    if (msg.type === 'CHUNK_ACK') {
      if (ackResolver) {
        const resolve = ackResolver
        ackResolver = null
        resolve(true)
      }
      return
    }

    if (msg.type !== 'FETCH_FILE_STREAM') return

    const { url, requestId } = msg
    if (!isAllowedMediaUrl(url)) {
      port.postMessage({ type: 'STREAM_ERROR', requestId, error: '仅允许从本地 Ooomni (127.0.0.1:24900) 拉取素材' })
      return
    }

    const controller = new AbortController()
    activeAbortController = controller

    try {
      const response = await fetch(url, { signal: controller.signal, cache: 'no-store' })
      if (!response.ok || !response.body) {
        throw new Error(`拉取素材失败 (HTTP ${response.status})`)
      }

      const totalBytes = Number(response.headers.get('content-length') || 0)
      const contentType = response.headers.get('content-type') || 'application/octet-stream'
      port.postMessage({ type: 'STREAM_META', requestId, totalBytes, contentType })

      const reader = response.body.getReader()
      let buffer = new Uint8Array(0)
      let sentBytes = 0

      const flushChunk = async (chunkBytes) => {
        if (disconnected || controller.signal.aborted) return false
        const base64 = uint8ToBase64(chunkBytes)
        const ackPromise = new Promise((resolve) => {
          ackResolver = resolve
        })
        port.postMessage({
          type: 'STREAM_CHUNK',
          requestId,
          base64,
          byteLength: chunkBytes.byteLength,
          sentBytes: sentBytes + chunkBytes.byteLength,
          totalBytes,
        })
        const ok = await ackPromise
        sentBytes += chunkBytes.byteLength
        return ok
      }

      while (true) {
        const { done, value } = await reader.read()
        if (disconnected || controller.signal.aborted) break

        if (value && value.byteLength > 0) {
          const merged = new Uint8Array(buffer.byteLength + value.byteLength)
          merged.set(buffer, 0)
          merged.set(value, buffer.byteLength)
          buffer = merged

          while (buffer.byteLength >= STREAM_CHUNK_BYTES) {
            const slice = buffer.slice(0, STREAM_CHUNK_BYTES)
            buffer = buffer.slice(STREAM_CHUNK_BYTES)
            const ok = await flushChunk(slice)
            if (!ok) return
          }
        }

        if (done) {
          if (buffer.byteLength > 0) {
            const ok = await flushChunk(buffer)
            if (!ok) return
          }
          break
        }
      }

      if (!disconnected && !controller.signal.aborted) {
        port.postMessage({ type: 'STREAM_END', requestId, totalBytes: sentBytes })
      }
    } catch (err) {
      if (!disconnected) {
        port.postMessage({
          type: 'STREAM_ERROR',
          requestId,
          error: controller.signal.aborted ? '传输已取消' : String(err?.message || err),
        })
      }
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null
      }
    }
  })
})

/** Studio 页面，或者插件自己的侧边栏（没有 tab） */
const isStudioSender = (sender) => !sender?.tab || ALLOWED_MEDIA_PREFIXES.some((p) => (sender.url || '').startsWith(p))

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'GET_STATUS') {
    sendResponse({ ok: true, task: currentTask })
    return false
  }

  if (message?.type === 'START_PUBLISH') {
    // 只有 Studio 页面能发起发布
    if (!isStudioSender(sender)) {
      sendResponse({ ok: false, error: '只能从 Ooomni 发起发布' })
      return false
    }
    const payload = message.payload || {}
    const platform = normalizePlatform(payload.platform)
    const cfg = getPlatformConfig(platform)
    const files = Array.isArray(payload.files) ? payload.files : []
    const hasText = Boolean(
      String(payload.title || '').trim() ||
        String(payload.body || '').trim() ||
        String(payload.bodyHtml || '').trim(),
    )
    if (files.length === 0 && !((platform === 'x' || platform === 'wechat') && hasText)) {
      sendResponse({ ok: false, error: '请至少选择 1 个视频或图片素材' })
      return false
    }
    if (payload.mode === 'image' && files.length > cfg.maxImages) {
      sendResponse({ ok: false, error: `${cfg.name}图文最多支持 ${cfg.maxImages} 张图片` })
      return false
    }
    for (const f of files) {
      if (!isAllowedMediaUrl(f.url)) {
        sendResponse({ ok: false, error: `非法素材地址：${f.url}` })
        return false
      }
    }
    if (payload.coverFile && !isAllowedMediaUrl(payload.coverFile.url)) {
      sendResponse({ ok: false, error: `非法封面地址：${payload.coverFile.url}` })
      return false
    }

    if (payload.coverFileLandscape && !isAllowedMediaUrl(payload.coverFileLandscape.url)) {
      sendResponse({ ok: false, error: `非法封面地址：${payload.coverFileLandscape.url}` })
      return false
    }

    if (activeAbortController) {
      activeAbortController.abort()
      activeAbortController = null
    }

    currentTask = createInitialTask(payload, sender.tab?.id ?? null)
    broadcastStatus()
    sendResponse({ ok: true, taskId: currentTask.id })

    ;(async () => {
      try {
        const tab = await findOrCreateCreatorTab(platform, currentTask.mode)
        if (!currentTask) return
        currentTask.targetTabId = tab.id
        await waitForTabComplete(tab.id)
        await new Promise((r) => setTimeout(r, 900))
        await dispatchTaskToCreatorTab()
      } catch (err) {
        updateTask({ status: 'error', message: String(err?.message || err) })
      }
    })()

    return false
  }

  if (message?.type === 'RESUME_AFTER_LOGIN') {
    if (!currentTask || currentTask.targetTabId == null) {
      sendResponse({ ok: false, error: '当前没有等待继续的发布任务' })
      return false
    }
    const cfg = getPlatformConfig(currentTask.platform)
    const targetUrl = getTargetPublishUrl(currentTask.platform, currentTask.mode)
    sendResponse({ ok: true })
    ;(async () => {
      try {
        const tab = await chrome.tabs.get(currentTask.targetTabId)
        if (!(tab.url || '').includes(cfg.publishUrlMatch)) {
          await chrome.tabs.update(tab.id, { url: targetUrl, active: true })
          await waitForTabComplete(tab.id)
          await new Promise((r) => setTimeout(r, 900))
        } else {
          await chrome.tabs.update(tab.id, { active: true })
        }
        await dispatchTaskToCreatorTab()
      } catch (err) {
        updateTask({ status: 'error', message: String(err?.message || err) })
      }
    })()
    return false
  }

  if (message?.type === 'CANCEL_TASK') {
    if (activeAbortController) {
      activeAbortController.abort()
      activeAbortController = null
    }
    if (currentTask) {
      if (currentTask.targetTabId != null) {
        chrome.tabs.sendMessage(currentTask.targetTabId, { type: 'CREATOR_CANCEL_TASK' }).catch(() => {})
      }
      updateTask({ status: 'cancelled', message: '已取消当前发布任务' })
    }
    sendResponse({ ok: true })
    return false
  }

  if (message?.type === 'CLEAR_OPFS') {
    ;(async () => {
      try {
        const tabs = await chrome.tabs.query({
          url: [
            'https://creator.xiaohongshu.com/*',
            'https://creator.douyin.com/*',
            'https://member.bilibili.com/*',
            'https://mp.weixin.qq.com/*',
            'https://www.instagram.com/*',
            'https://studio.youtube.com/*',
            'https://x.com/*',
          ],
        })
        if (tabs.length === 0) {
          sendResponse({ ok: false, error: '请先打开任一已支持平台页面后再清理该域下 OPFS 缓存' })
          return
        }
        let cleared = 0
        for (const t of tabs) {
          if (t.id == null) continue
          const r = await chrome.tabs.sendMessage(t.id, { type: 'CREATOR_CLEAR_OPFS' }).catch(() => null)
          if (r?.ok) cleared += 1
        }
        sendResponse({ ok: cleared > 0, cleared })
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err) })
      }
    })()
    return true
  }

  if (message?.type === 'CREATOR_PROGRESS_REPORT') {
    if (currentTask && (!message.taskId || message.taskId === currentTask.id)) {
      updateTask(message.patch || {})
    }
    sendResponse({ ok: true })
    return false
  }

  if (message?.type === 'CREATE_DOUYIN_COLLECTION') {
    const fromActivePublishTab =
      currentTask?.platform === 'douyin' &&
      currentTask?.targetTabId != null &&
      sender?.tab?.id === currentTask.targetTabId
    if (!isStudioSender(sender) && !fromActivePublishTab) {
      sendResponse({ ok: false, error: '只能从 Ooomni 或当前抖音发布任务发起创建合集' })
      return false
    }
    const payload = message.payload || {}
    const name = String(payload.name || '').trim().slice(0, 20)
    if (!name) {
      sendResponse({ ok: false, error: '合集名称不能为空' })
      return false
    }
    const coverFile = payload.coverFile || null
    if (coverFile && !isAllowedMediaUrl(coverFile.url)) {
      sendResponse({ ok: false, error: `非法合集封面地址：${coverFile.url}` })
      return false
    }
    createDouyinCollectionInTempTab({
      name,
      desc: String(payload.desc || '').trim().slice(0, 200),
      coverFile,
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }))
    return true
  }

  if (message?.type === 'GET_ANALYTICS_STATUS') {
    chrome.storage.local.get(ANALYTICS_STORAGE_KEY).then((stored) => {
      sendResponse({
        ok: true,
        task: currentAnalyticsTask,
        latest: stored?.[ANALYTICS_STORAGE_KEY] || null,
      })
    }).catch(() => {
      sendResponse({ ok: true, task: currentAnalyticsTask, latest: null })
    })
    return true
  }

  if (message?.type === 'CANCEL_ANALYTICS_SYNC') {
    analyticsAbortFlag = true
    if (currentAnalyticsTask) {
      updateAnalyticsTask({ status: 'cancelled', message: '已取消作品数据同步' })
    }
    sendResponse({ ok: true })
    return false
  }

  if (message?.type === 'START_ANALYTICS_SYNC') {
    if (!isStudioSender(sender)) {
      sendResponse({ ok: false, error: '只能从 Studio 发起' })
      return false
    }
    const payload = message.payload || {}
    const platforms = Array.isArray(payload.platforms) && payload.platforms.length > 0
      ? [...new Set(payload.platforms.map(normalizePlatform).filter((p) => ALL_PLATFORMS.includes(p)))]
      : [...ALL_PLATFORMS]
    const limit = Math.max(1, Math.min(80, Number(payload.limit) || 40))
    const projectId = String(payload.projectId || '')
    if (!projectId) {
      sendResponse({ ok: false, error: '先选要存到哪个账号' })
      return false
    }
    const includeXhsDetail = payload.includeXhsDetail !== false

    if (currentAnalyticsTask && currentAnalyticsTask.status === 'running') {
      sendResponse({ ok: false, error: '当前已有数据同步任务在运行，请稍候' })
      return false
    }

    analyticsAbortFlag = false
    currentAnalyticsTask = {
      id: `sync_${Date.now()}`,
      status: 'running',
      platforms,
      projectId,
      limit,
      message: '正在准备同步作品数据…',
      results: {},
      errors: {},
      startedAt: new Date().toISOString(),
      updatedAt: Date.now(),
    }
    broadcastAnalyticsStatus()
    sendResponse({ ok: true, taskId: currentAnalyticsTask.id })

    runAnalyticsSyncWorkflow({ platforms, limit, projectId, includeXhsDetail })
    return false
  }

  if (message?.type === 'START_POST_SYNC') {
    if (!isStudioSender(sender)) {
      sendResponse({ ok: false, error: '只能从 Studio 发起' })
      return false
    }
    const { projectId, id, url, title } = message.payload || {}
    const platform = ALL_PLATFORMS.find((p) => p === message.payload?.platform)
    if (!projectId || !platform || !id) {
      sendResponse({ ok: false, error: '缺少帖子信息' })
      return false
    }
    if (currentAnalyticsTask?.status === 'running') {
      sendResponse({ ok: false, error: '正在同步别的数据，等它完成再来' })
      return false
    }
    analyticsAbortFlag = false
    currentAnalyticsTask = {
      id: `post_${Date.now()}`,
      status: 'running',
      platforms: [platform],
      projectId,
      post: { platform, id },
      message: `正在打开${getPlatformConfig(platform).name}上的这条帖子…`,
      startedAt: new Date().toISOString(),
    }
    broadcastAnalyticsStatus()
    sendResponse({ ok: true, taskId: currentAnalyticsTask.id })
    runPostSync({ projectId, platform, id: String(id), url: String(url || ''), title: String(title || '') }, sender.tab)
    return false
  }

  return false
})

/** 先去帖子页面读评论，再刷新这个平台的数字，最后回到 Studio */
async function runPostSync(post, studioTab) {
  const cfg = getPlatformConfig(post.platform)
  const notes = []
  // 滚动读评论可能超过 30 秒，别让浏览器把插件后台收掉
  const alive = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000)
  try {
    if (canReadComments(post.platform)) {
      try {
        const res = await readPost(post, {
          openTab: (url) => chrome.tabs.create({ url, active: true }),
          waitForTab: (id) => waitForTabComplete(id, 30000),
          aborted: () => analyticsAbortFlag,
          progress: (message) => updateAnalyticsTask({ message }),
        })
        const saved = await postToStudio('/api/analytics/post', {
          projectId: post.projectId,
          platform: post.platform,
          itemId: post.id,
          url: res.url,
          metrics: res.metrics,
          comments: res.comments,
        })
        notes.push(res.comments ? `读到 ${saved.comments} 条评论` : '评论没读到，可能是页面改版了')
      } catch (err) {
        notes.push(`评论没抓到：${String(err?.message || err)}`)
      }
    } else notes.push(`${cfg.name}的评论还不支持`)
    if (analyticsAbortFlag) return
    await runAnalyticsSyncWorkflow({ platforms: [post.platform], limit: 40, projectId: post.projectId, includeXhsDetail: true, notes })
  } finally {
    clearInterval(alive)
    if (studioTab?.id != null) chrome.tabs.update(studioTab.id, { active: true }).catch(() => {})
  }
}

async function postToStudio(pathname, body) {
  const resp = await fetch(`${STUDIO_API_BASE}${pathname}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) throw new Error(data.error || `Studio 返回 ${resp.status}`)
  return data
}

async function broadcastAnalyticsStatus() {
  const snapshot = currentAnalyticsTask ? { ...currentAnalyticsTask, updatedAt: Date.now() } : null
  if (currentAnalyticsTask) currentAnalyticsTask.updatedAt = snapshot.updatedAt
  try {
    const studioTabs = await chrome.tabs.query({
      url: ['http://127.0.0.1:24900/*', 'http://localhost:24900/*'],
    })
    for (const tab of studioTabs) {
      if (tab.id != null) {
        chrome.tabs.sendMessage(tab.id, { type: 'ANALYTICS_STATUS_UPDATE', task: snapshot }).catch(() => {})
      }
    }
  } catch {
    // ignore
  }
  chrome.runtime.sendMessage({ type: 'ANALYTICS_STATUS_UPDATE', task: snapshot }).catch(() => {})
}

async function broadcastAnalyticsResult(result) {
  try {
    const studioTabs = await chrome.tabs.query({
      url: ['http://127.0.0.1:24900/*', 'http://localhost:24900/*'],
    })
    for (const tab of studioTabs) {
      if (tab.id != null) {
        chrome.tabs.sendMessage(tab.id, { type: 'ANALYTICS_RESULT', result }).catch(() => {})
      }
    }
  } catch {
    // ignore
  }
  chrome.runtime.sendMessage({ type: 'ANALYTICS_RESULT', result }).catch(() => {})
}

function updateAnalyticsTask(patch) {
  if (!currentAnalyticsTask) return
  currentAnalyticsTask = {
    ...currentAnalyticsTask,
    ...patch,
    updatedAt: Date.now(),
  }
  broadcastAnalyticsStatus()
}

function normalizeMatchKey(title, publishTime) {
  const t = String(title || '').trim().replace(/\s+/g, '')
  const p = String(publishTime || '').trim().slice(0, 16)
  return `${p}::${t.slice(0, 24)}`
}

async function scrapePlatformInTempTab(platform, url, mode, limit) {
  const cfg = getPlatformConfig(platform)
  const selectors = await getPlatformSelectors(platform)
  const tab = await chrome.tabs.create({ url, active: false })
  let keepTabOpen = false

  try {
    await waitForTabComplete(tab.id, 30000)
    await new Promise((r) => setTimeout(r, 1500))
    if (analyticsAbortFlag) {
      return { ok: false, code: 'cancelled', error: '数据同步已取消' }
    }

    const resp = await sendToTabWithRetry(
      tab.id,
      {
        type: 'CREATOR_SCRAPE_ANALYTICS',
        task: {
          platform,
          platformName: cfg.name,
          mode,
          limit,
        },
        selectors,
      },
      16,
      500,
    )

    if (resp?.code === 'login_required' || resp?.code === 'captcha_required') {
      keepTabOpen = true
      await chrome.tabs.update(tab.id, { active: true }).catch(() => {})
    }
    return resp || { ok: false, code: 'empty_response', error: `${cfg.name}未返回数据` }
  } finally {
    if (!keepTabOpen && tab?.id != null) {
      chrome.tabs.remove(tab.id).catch(() => {})
    }
  }
}

async function createDouyinCollectionInTempTab({ name, desc, coverFile }) {
  const cfg = getPlatformConfig('douyin')
  const selectors = await getPlatformSelectors('douyin')
  const targetUrl = cfg.collectionCreateUrl || 'https://creator.douyin.com/creator-micro/content/collection/create'
  let tab = null
  let keepTabOpen = false

  try {
    if (coverFile?.url) {
      try {
        await fetch(`${STUDIO_API_BASE}/api/publish-grant`, {
          method: 'POST',
          body: JSON.stringify({ origin: 'https://creator.douyin.com', urls: [coverFile.url] }),
        })
      } catch {
        // fallback to canvas or background fetch
      }
    }

    tab = await chrome.tabs.create({ url: targetUrl, active: false })
    await waitForTabComplete(tab.id, 30000)
    await new Promise((r) => setTimeout(r, 1200))

    const resp = await sendToTabWithRetry(
      tab.id,
      {
        type: 'CREATOR_CREATE_DOUYIN_COLLECTION',
        payload: { name, desc, coverFile },
        selectors,
      },
      16,
      500,
    )

    if (resp?.code === 'login_required' || resp?.code === 'captcha_required') {
      keepTabOpen = true
      await chrome.tabs.update(tab.id, { active: true }).catch(() => {})
    }
    return resp || { ok: false, error: '抖音创建合集页未返回结果' }
  } finally {
    if (!keepTabOpen && tab?.id != null) {
      chrome.tabs.remove(tab.id).catch(() => {})
    }
  }
}

async function runAnalyticsSyncWorkflow({ platforms, limit, projectId, includeXhsDetail, notes = [] }) {
  const platformData = {}
  const platformErrors = {}

  try {
    for (const platform of platforms) {
      if (analyticsAbortFlag) break
      const cfg = getPlatformConfig(platform)
      updateAnalyticsTask({ message: `正在读取${cfg.name}作品数据（最多 ${limit} 条）…` })

      let listRes
      if (platform === 'instagram' || platform === 'x') {
        const profRes = await scrapePlatformInTempTab(platform, cfg.manageUrl, 'resolve_profile', limit)
        if (!profRes?.ok || !profRes.profileHref) {
          platformErrors[platform] = {
            code: profRes?.code || 'error',
            error: profRes?.error || `${cfg.name}未定位到账号主页`,
          }
          continue
        }
        const origin = platform === 'instagram' ? 'https://www.instagram.com' : 'https://x.com'
        const profileUrl = profRes.profileHref.startsWith('http') ? profRes.profileHref : `${origin}${profRes.profileHref}`
        listRes = await scrapePlatformInTempTab(platform, profileUrl, 'list', limit)
      } else if (platform === 'wechat') {
        let token = await findExistingWechatToken()
        if (!token) {
          const tokRes = await scrapePlatformInTempTab('wechat', cfg.manageUrl, 'resolve_wechat_token', limit)
          if (!tokRes?.ok || !tokRes.token) {
            platformErrors.wechat = {
              code: tokRes?.code || 'login_required',
              error: tokRes?.error || '微信公众号未登录',
            }
            continue
          }
          token = tokRes.token
        }
        const publishListUrl = `https://mp.weixin.qq.com/cgi-bin/appmsgpublish?sub=list&begin=0&count=${Math.min(20, limit)}&token=${encodeURIComponent(token)}&lang=zh_CN`
        listRes = await scrapePlatformInTempTab('wechat', publishListUrl, 'list', limit)
      } else if (platform === 'youtube') {
        const chRes = await scrapePlatformInTempTab('youtube', cfg.manageUrl, 'resolve_channel', limit)
        if (!chRes?.ok || !chRes.channelId) {
          platformErrors.youtube = {
            code: chRes?.code || 'error',
            error: chRes?.error || 'YouTube Studio 未定位到频道',
          }
          continue
        }
        const videosUrl = `https://studio.youtube.com/channel/${chRes.channelId}/videos/upload`
        const shortsUrl = `https://studio.youtube.com/channel/${chRes.channelId}/videos/short`
        const vidRes = await scrapePlatformInTempTab('youtube', videosUrl, 'list', limit)
        if (!vidRes?.ok) {
          listRes = vidRes
        } else {
          const shortRes = !analyticsAbortFlag
            ? await scrapePlatformInTempTab('youtube', shortsUrl, 'list', limit)
            : { ok: false, items: [] }
          const byId = new Map()
          for (const it of [...(vidRes.items || []), ...(shortRes?.ok ? shortRes.items || [] : [])]) {
            const key = it.id || `${it.publishTime}::${it.title}`
            if (!byId.has(key)) byId.set(key, it)
          }
          listRes = {
            ...vidRes,
            items: [...byId.values()].slice(0, limit),
          }
        }
      } else {
        listRes = await scrapePlatformInTempTab(platform, cfg.manageUrl, 'list', limit)
      }

      if (!listRes?.ok) {
        platformErrors[platform] = {
          code: listRes?.code || 'error',
          error: listRes?.error || `${cfg.name}读取失败`,
        }
        continue
      }

      let items = Array.isArray(listRes.items) ? listRes.items : []

      // Enrich XHS notes with impressions / coverCtr / newFollowers / avgWatchSec from data-analysis table
      if (platform === 'xhs' && includeXhsDetail && cfg.analyticsUrl && !analyticsAbortFlag) {
        updateAnalyticsTask({ message: `已读到 ${items.length} 条小红书笔记，正在补充曝光与涨粉数据…` })
        const detailRes = await scrapePlatformInTempTab('xhs', cfg.analyticsUrl, 'xhs_detail', limit)
        if (detailRes?.ok && Array.isArray(detailRes.items)) {
          const detailMap = new Map()
          for (const d of detailRes.items) {
            detailMap.set(normalizeMatchKey(d.title, d.publishTime), d.metrics || {})
          }
          items = items.map((item) => {
            const extra = detailMap.get(normalizeMatchKey(item.title, item.publishTime))
            if (!extra) return item
            return {
              ...item,
              metrics: {
                ...item.metrics,
                impressions: extra.impressions ?? item.metrics.impressions,
                coverCtr: extra.coverCtr ?? item.metrics.coverCtr,
                newFollowers: extra.newFollowers ?? item.metrics.newFollowers,
                avgWatchSec: extra.avgWatchSec ?? item.metrics.avgWatchSec,
                danmaku: extra.danmaku ?? item.metrics.danmaku,
                views: extra.views ?? item.metrics.views,
              },
            }
          })
        }
      }

      platformData[platform] = {
        platform,
        platformName: cfg.name,
        scrapedAt: listRes.scrapedAt || new Date().toISOString(),
        sourceUrl: listRes.sourceUrl || cfg.manageUrl,
        accountSummary: listRes.accountSummary || undefined,
        account: listRes.account || null,
        count: items.length,
        items,
      }
    }

    if (analyticsAbortFlag) {
      updateAnalyticsTask({ status: 'cancelled', message: '已取消作品数据同步' })
      return
    }

    const syncedAt = new Date().toISOString()
    const payload = {
      projectId,
      syncedAt,
      platforms: platformData,
      errors: platformErrors,
    }

    await chrome.storage.local.set({ [ANALYTICS_STORAGE_KEY]: payload }).catch(() => {})

    // Persist back to local Ooomni server if running
    let studioSaved = false
    let studioSaveError = ''
    let saved = {}
    try {
      saved = await postToStudio('/api/analytics/sync', payload)
      studioSaved = true
    } catch (err) {
      studioSaveError = String(err?.message || err)
    }

    const nameOf = (p) => getPlatformConfig(p).name
    const rejected = Object.entries(saved.rejected || {})
    const waiting = Object.keys(saved.waiting || {})
    const usable = Object.values(platformData).filter((p) => !saved.rejected?.[p.platform])
    const status = usable.length > 0 && studioSaved ? 'done' : 'error'
    const fullMessage = [
      ...notes,
      usable.length > 0 ? `读到 ${usable.map((p) => `${p.platformName} ${p.count} 条`).join('，')}` : '没有读到作品数据',
      waiting.length > 0 ? `${waiting.map(nameOf).join('、')}要在 Studio 里确认是哪个号` : '',
      ...rejected.map(([p, why]) => `${nameOf(p)}：${why}`),
      ...Object.entries(platformErrors).map(([p, e]) => `${nameOf(p)}：${e.error}`),
      studioSaved ? '' : `没能存进 Studio：${studioSaveError}`,
    ].filter(Boolean).join('；')

    const finalResult = { ...payload, studioSaved, studioSaveError, message: fullMessage }
    updateAnalyticsTask({
      status,
      message: fullMessage,
      results: platformData,
      errors: platformErrors,
      studioSaved,
      finishedAt: syncedAt,
    })
    broadcastAnalyticsResult(finalResult)
  } catch (err) {
    updateAnalyticsTask({
      status: 'error',
      message: `同步异常：${String(err?.message || err)}`,
    })
  }
}
