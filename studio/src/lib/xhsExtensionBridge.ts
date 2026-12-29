const SOURCE_PAGE = 'omni-studio-page'
const SOURCE_EXT = 'omni-studio-extension'

export type ExtensionPlatform = 'xhs' | 'douyin' | 'bilibili' | 'wechat' | 'instagram' | 'youtube' | 'x'
export type PublishPlatform = ExtensionPlatform

export interface PublishMeta {
  scheduleTime?: string // YYYY-MM-DD HH:mm
  visibility?: 'public' | 'friends' | 'private'
  originalClaim?: boolean // xhs
  allowCopy?: boolean // xhs
  aiGenerated?: boolean // xhs: 笔记含AI合成内容
  allowSave?: boolean // douyin
  collection?: string // 合集名称（xhs / douyin）
  collectionDesc?: string // 新建合集简介
  autoCreateCollection?: boolean // 找不到合集时是否自动创建（默认 true）
  digest?: string // wechat
  author?: string // wechat
}

export interface XhsPublishFile {
  name: string
  url: string
  size: number
  kind: 'video' | 'image'
}

export interface XhsPublishPayload {
  platform: ExtensionPlatform
  mode: 'video' | 'image'
  title: string
  body: string
  bodyHtml?: string
  hashtags?: string[]
  coverFile?: XhsPublishFile | null
  coverFileLandscape?: XhsPublishFile | null // bilibili 首页推荐 / 抖音横版封面 4:3
  meta?: PublishMeta
  files: XhsPublishFile[]
  projectId: string
  postId: string
}

export interface XhsTaskProgress {
  fileIndex: number
  fileCount: number
  fileName: string
  loadedBytes: number
  totalBytes: number
  percent: number
  channel: string
}

export interface XhsTaskState {
  id: string
  platform?: ExtensionPlatform
  platformName?: string
  status:
    | 'idle'
    | 'opening_target'
    | 'opening_xhs'
    | 'checking_login'
    | 'login_required'
    | 'streaming_opfs'
    | 'injecting_files'
    | 'filling_copy'
    | 'ready_for_human'
    | 'error'
    | 'cancelled'
  message: string
  mode: 'video' | 'image'
  projectId?: string
  postId?: string
  progress?: XhsTaskProgress
  warnings?: string[]
  updatedAt?: number
}

function sendExtensionRequest<T = Record<string, unknown>>(
  type: string,
  payload?: unknown,
  expectedReplyType = 'OMNI_XHS_ACK',
  timeoutMs = 2500,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const requestId = `omni_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage)
      reject(new Error('未检测到 Ooomni 发布助手插件'))
    }, timeoutMs)

    function onMessage(event: MessageEvent) {
      if (event.source !== window || event.origin !== window.location.origin) return
      const msg = event.data
      if (!msg || msg.source !== SOURCE_EXT || msg.type !== expectedReplyType) return
      if (msg.payload?.requestId !== requestId) return
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      resolve(msg.payload as T)
    }

    window.addEventListener('message', onMessage)
    window.postMessage({ source: SOURCE_PAGE, type, requestId, payload }, window.location.origin)
  })
}

export async function pingXhsExtension(): Promise<{
  installed: boolean
  version?: string
  task?: XhsTaskState | null
}> {
  try {
    const res = await sendExtensionRequest<{
      ok: boolean
      version?: string
      task?: XhsTaskState | null
    }>('OMNI_XHS_PING', undefined, 'OMNI_XHS_PONG', 1200)
    if (res?.ok) {
      return { installed: true, version: res.version, task: res.task || null }
    }
    return { installed: false }
  } catch {
    return { installed: false }
  }
}

export async function startXhsPublish(payload: XhsPublishPayload) {
  return sendExtensionRequest<{ ok: boolean; taskId?: string; error?: string }>(
    'OMNI_XHS_START_PUBLISH',
    payload,
    'OMNI_XHS_ACK',
    5000,
  )
}

export async function resumeXhsPublish() {
  return sendExtensionRequest<{ ok: boolean; error?: string }>('OMNI_XHS_RESUME', undefined, 'OMNI_XHS_ACK', 3000)
}

export async function cancelXhsPublish() {
  return sendExtensionRequest<{ ok: boolean; error?: string }>('OMNI_XHS_CANCEL', undefined, 'OMNI_XHS_ACK', 3000)
}

export interface AnalyticsMetrics {
  views: number | null
  likes: number | null
  comments: number | null
  collects: number | null
  shares: number | null
  impressions?: number | null
  coverCtr?: number | null
  newFollowers?: number | null
  avgWatchSec?: number | null
  completionRate?: number | null
  bounce2sRate?: number | null
  avgPlayRatio?: number | null
  danmaku?: number | null
}

export interface AnalyticsWorkItem {
  platform: ExtensionPlatform
  id: string | null
  title: string
  rawText?: string
  publishTime: string
  duration: string | null
  coverUrl?: string
  sticky?: boolean
  auditStatus?: string
  matchedPostId?: string | null
  metrics: AnalyticsMetrics
}

export interface AnalyticsSyncTaskState {
  id: string
  status: 'running' | 'done' | 'error' | 'cancelled'
  platforms: ExtensionPlatform[]
  projectId: string
  limit: number
  message: string
  studioSaved?: boolean
  updatedAt?: number
}

export interface AnalyticsSyncResult {
  projectId: string
  syncedAt: string
  platforms: Record<string, { platform: ExtensionPlatform; platformName: string; count: number; items: AnalyticsWorkItem[] }>
  errors?: Record<string, { code: string; error: string }>
  studioSaved?: boolean
  studioSaveError?: string
  message?: string
}

export function startAnalyticsSync(payload?: {
  platforms?: ExtensionPlatform[]
  limit?: number
  projectId?: string
  includeXhsDetail?: boolean
}) {
  return sendExtensionRequest<{ ok: boolean; taskId?: string; error?: string }>(
    'OMNI_ANALYTICS_SYNC',
    payload || { platforms: ['xhs', 'douyin'], limit: 40 },
    'OMNI_XHS_ACK',
    5000,
  )
}

/** 打开这条帖子读评论，再刷新它所在平台的数字 */
export function startPostSync(payload: { projectId: string; platform: ExtensionPlatform; id: string; url: string; title: string }) {
  return sendExtensionRequest<{ ok: boolean; taskId?: string; error?: string }>('OMNI_POST_SYNC', payload, 'OMNI_XHS_ACK', 5000)
}

export function getAnalyticsStatus() {
  return sendExtensionRequest<{
    ok: boolean
    task?: AnalyticsSyncTaskState | null
    latest?: AnalyticsSyncResult | null
  }>('OMNI_ANALYTICS_STATUS', undefined, 'OMNI_XHS_ACK', 3000)
}

export function cancelAnalyticsSync() {
  return sendExtensionRequest<{ ok: boolean; error?: string }>(
    'OMNI_ANALYTICS_CANCEL',
    undefined,
    'OMNI_XHS_ACK',
    3000,
  )
}

export function subscribeXhsExtensionEvents(handlers: {
  onReady?: (version: string) => void
  onStatus?: (task: XhsTaskState | null) => void
  onAnalyticsStatus?: (task: AnalyticsSyncTaskState | null) => void
  onAnalyticsResult?: (result: AnalyticsSyncResult) => void
}) {
  function onMessage(event: MessageEvent) {
    if (event.source !== window || event.origin !== window.location.origin) return
    const msg = event.data
    if (!msg || msg.source !== SOURCE_EXT) return
    if (msg.type === 'OMNI_XHS_READY' && handlers.onReady) {
      handlers.onReady(msg.payload?.version || msg.version || '0.2.0')
    }
    if (msg.type === 'OMNI_XHS_STATUS' && handlers.onStatus) {
      handlers.onStatus((msg.payload || null) as XhsTaskState | null)
    }
    if (msg.type === 'OMNI_ANALYTICS_STATUS_UPDATE' && handlers.onAnalyticsStatus) {
      handlers.onAnalyticsStatus((msg.payload || null) as AnalyticsSyncTaskState | null)
    }
    if (msg.type === 'OMNI_ANALYTICS_RESULT' && handlers.onAnalyticsResult) {
      handlers.onAnalyticsResult(msg.payload as AnalyticsSyncResult)
    }
  }
  window.addEventListener('message', onMessage)
  return () => window.removeEventListener('message', onMessage)
}
