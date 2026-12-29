import type { PublishPlatform } from '@/lib/xhsExtensionBridge'

export interface PlatformPublishConfig {
  mode: 'video' | 'image'
  title: string
  body: string
  hashtags: string[]
  videoUrl?: string
  coverUrl?: string
  coverUrlLandscape?: string // 4:3 landscape cover: douyin 横版, bilibili 首页推荐
  scheduleEnabled: boolean
  scheduleTime: string // YYYY-MM-DD HH:mm
  visibility: 'public' | 'friends' | 'private'
  originalClaim?: boolean // xhs
  allowCopy?: boolean // xhs
  aiGenerated?: boolean // xhs: 笔记含AI合成内容
  allowSave?: boolean // douyin
  collection?: string // 合集名称（xhs / douyin，上限 20 字）
  collectionDesc?: string // 新建合集时的简介（xhs 上限 50 字，douyin 上限 200 字）
  autoCreateCollection?: boolean // 平台不存在该合集时自动创建（默认 true）
  bodyHtml?: string // wechat rich HTML
  digest?: string // wechat summary
  author?: string // wechat author
}

export interface PostPublishConfig {
  version: number
  persisted?: boolean
  updatedAt?: string
  status?: string
  publishedAt?: string
  xhs: PlatformPublishConfig
  douyin: PlatformPublishConfig
  wechat?: PlatformPublishConfig
  bilibili?: PlatformPublishConfig
  instagram?: PlatformPublishConfig
  youtube?: PlatformPublishConfig
  x?: PlatformPublishConfig
}

export function normalizeHashtag(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '')
}

export function parseHashtagInput(raw: string): string[] {
  return [
    ...new Set(
      String(raw || '')
        .split(/[\s,，、]+/)
        .map(normalizeHashtag)
        .filter(Boolean),
    ),
  ]
}

export function composeBodyWithHashtags(body: string, hashtags: string[]): string {
  const cleanBody = String(body || '').trim()
  const cleanTags = [...new Set((hashtags || []).map(normalizeHashtag).filter(Boolean))]
  const tagLine = cleanTags.map((t) => `#${t}`).join(' ')
  if (cleanBody && tagLine) return `${cleanBody}\n\n${tagLine}`
  return cleanBody || tagLine
}

export function toDatetimeLocalValue(scheduleTime: string): string {
  if (!scheduleTime) return ''
  // "2026-12-24 19:00" -> "2026-12-24T19:00"
  return scheduleTime.trim().replace(' ', 'T').slice(0, 16)
}

export function fromDatetimeLocalValue(inputVal: string): string {
  if (!inputVal) return ''
  // "2026-12-24T19:00" -> "2026-12-24 19:00"
  return inputVal.trim().replace('T', ' ').slice(0, 16)
}

export function buildPresetScheduleTime(preset: 'tonight19' | 'tomorrow9' | 'tomorrow19' | 'plus2h'): string {
  const now = new Date()
  const d = new Date(now)
  if (preset === 'plus2h') {
    d.setTime(now.getTime() + 2 * 60 * 60 * 1000)
  } else if (preset === 'tonight19') {
    d.setHours(19, 0, 0, 0)
    if (d.getTime() <= now.getTime() + 15 * 60 * 1000) {
      d.setDate(d.getDate() + 1)
    }
  } else if (preset === 'tomorrow9') {
    d.setDate(d.getDate() + 1)
    d.setHours(9, 0, 0, 0)
  } else if (preset === 'tomorrow19') {
    d.setDate(d.getDate() + 1)
    d.setHours(19, 0, 0, 0)
  }
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function defaultPlatformConfig(platform: PublishPlatform, fallbackTitle = ''): PlatformPublishConfig {
  return {
    mode: platform === 'wechat' || platform === 'x' ? 'image' : 'video',
    title: fallbackTitle,
    body: '',
    hashtags: [],
    videoUrl: '',
    coverUrl: '',
    scheduleEnabled: false,
    scheduleTime: '',
    visibility: 'public',
    ...(platform === 'xhs'
      ? { originalClaim: false, allowCopy: true, aiGenerated: false, collection: '', collectionDesc: '', autoCreateCollection: true }
      : platform === 'wechat'
        ? { bodyHtml: '', digest: '', author: '' }
        : platform === 'douyin'
          ? { coverUrlLandscape: '', allowSave: true, collection: '', collectionDesc: '', autoCreateCollection: true }
          : platform === 'bilibili'
            ? { coverUrlLandscape: '' }
            : {}),
  }
}

export async function savePublishConfigToServer(
  projectId: string,
  postId: string,
  config: PostPublishConfig,
): Promise<PostPublishConfig> {
  const res = await fetch('/api/publish-config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, postId, config }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.ok) {
    throw new Error(data.error || '保存发布配置失败')
  }
  return data.publishConfig as PostPublishConfig
}
