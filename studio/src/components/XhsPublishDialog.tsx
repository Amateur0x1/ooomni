import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Film,
  FolderPlus,
  Hash,
  Image as ImageIcon,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  Save,
  Send,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/ui/date-input'
import { cn } from '@/lib/utils'
import { assetFolderLabel, isSameAsset, missingAssigned, otherAssets, platformAssets } from '@/lib/platformAssets'
import {
  cancelXhsPublish,
  pingXhsExtension,
  resumeXhsPublish,
  startXhsPublish,
  subscribeXhsExtensionEvents,
  type PublishMeta,
  type PublishPlatform,
  type XhsTaskState,
} from '@/lib/xhsExtensionBridge'
import {
  buildPresetScheduleTime,
  defaultPlatformConfig,
  fromDatetimeLocalValue,
  parseHashtagInput,
  savePublishConfigToServer,
  toDatetimeLocalValue,
  type PostPublishConfig,
} from '@/lib/publishConfig'

export interface XhsDialogMediaFile {
  name: string
  subdir: string
  ext: string
  size: number
  kind: 'video' | 'image' | 'audio' | 'text' | 'other'
  url: string
}

export interface XhsDialogPost {
  id: string
  title: string
  summary: string
  draft: string
  xhsCopy?: { title: string; body: string; hashtags?: string[]; raw: string }
  douyinCopy?: { title: string; body: string; hashtags?: string[]; raw: string }
  publishConfig?: PostPublishConfig
  videos: XhsDialogMediaFile[]
  covers: XhsDialogMediaFile[]
  rawFiles: XhsDialogMediaFile[]
}

interface XhsPublishDialogProps {
  open: boolean
  onClose: () => void
  projectId: string
  projectName: string
  post: XhsDialogPost
  initialPlatform?: PublishPlatform
  initialVideoUrl?: string | null
  onConfigSaved?: (nextConfig: PostPublishConfig) => void
}


const PLATFORM_META = {
  xhs: {
    name: '小红书',
    maxTitle: 20,
    maxImages: 18,
    btnClass: 'bg-[#ff2442] text-white hover:bg-[#e11d38]',
    ringClass: 'border-[#ff2442] bg-[#ff2442]/10',
    badgeColor: '#ff2442',
  },
  douyin: {
    name: '抖音',
    maxTitle: 30,
    maxImages: 35,
    btnClass: 'bg-[#fe2c55] text-white hover:bg-[#e11d48]',
    ringClass: 'border-[#fe2c55] bg-[#fe2c55]/10',
    badgeColor: '#fe2c55',
  },
  wechat: {
    name: '微信公众号',
    maxTitle: 64,
    maxImages: 20,
    btnClass: 'bg-[#07c160] text-white hover:bg-[#06ad56]',
    ringClass: 'border-[#07c160] bg-[#07c160]/10',
    badgeColor: '#07c160',
  },
  bilibili: {
    name: 'B站',
    maxTitle: 80,
    maxImages: 1,
    btnClass: 'bg-[#fb7299] text-white hover:bg-[#e85f86]',
    ringClass: 'border-[#fb7299] bg-[#fb7299]/10',
    badgeColor: '#fb7299',
  },
  instagram: {
    name: 'Instagram',
    maxTitle: 100,
    maxImages: 10,
    btnClass: 'bg-[#e1306c] text-white hover:bg-[#c8235a]',
    ringClass: 'border-[#e1306c] bg-[#e1306c]/10',
    badgeColor: '#e1306c',
  },
  youtube: {
    name: 'YouTube',
    maxTitle: 100,
    maxImages: 1,
    btnClass: 'bg-[#ff0000] text-white hover:bg-[#cc0000]',
    ringClass: 'border-[#ff0000] bg-[#ff0000]/10',
    badgeColor: '#ff0000',
  },
  x: {
    name: 'X (Twitter)',
    maxTitle: 280,
    maxImages: 4,
    btnClass: 'bg-[#1d9bf0] text-white hover:bg-[#1a8cd8]',
    ringClass: 'border-[#1d9bf0] bg-[#1d9bf0]/10',
    badgeColor: '#1d9bf0',
  },
} as const

function formatBytes(bytes: number) {
  if (!bytes) return '0 B'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function toAbsoluteUrl(relUrl: string) {
  return new URL(relUrl, window.location.origin).toString()
}

export function XhsPublishDialog({
  open,
  onClose,
  projectId,
  projectName,
  post,
  initialPlatform = 'xhs',
  initialVideoUrl,
  onConfigSaved,
}: XhsPublishDialogProps) {
  const [platform, setPlatform] = useState<PublishPlatform>(initialPlatform)
  const pInfo = PLATFORM_META[platform]

  const [showAllAssets, setShowAllAssets] = useState(false)
  const assignedVideoUrl = post.publishConfig?.[platform]?.videoUrl || ''
  const openedVideoUrl = platform === initialPlatform ? initialVideoUrl : null

  // 默认只列本平台指定的和本平台文件夹里的，其他版本要点开才看得到
  const ownVideos = useMemo(
    () => platformAssets(post.videos, platform, [openedVideoUrl || assignedVideoUrl]),
    [post.videos, platform, openedVideoUrl, assignedVideoUrl],
  )
  const videoCandidates = showAllAssets ? otherAssets(post.videos, platform) : ownVideos
  const missingVideo = missingAssigned(post.videos, assignedVideoUrl)

  const allImages = useMemo(() => {
    const all = [...post.covers, ...post.rawFiles.filter((f) => f.kind === 'image')]
    const seen = new Set<string>()
    return all.filter((f) => {
      if (seen.has(f.url)) return false
      seen.add(f.url)
      return true
    })
  }, [post.covers, post.rawFiles])
  const ownImages = useMemo(
    () => platformAssets(allImages, platform, []),
    [allImages, platform],
  )
  const imageCandidates = showAllAssets ? otherAssets(allImages, platform) : ownImages

  const [mode, setMode] = useState<'video' | 'image'>('video')
  const [selectedVideoUrl, setSelectedVideoUrl] = useState<string>('')
  const [selectedImageUrls, setSelectedImageUrls] = useState<string[]>([])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [bodyHtml, setBodyHtml] = useState('')
  const [digest, setDigest] = useState('')
  const [author, setAuthor] = useState('')
  const [hashtags, setHashtags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')

  const [scheduleEnabled, setScheduleEnabled] = useState(false)
  const [scheduleInput, setScheduleInput] = useState('')
  const [visibility, setVisibility] = useState<'public' | 'friends' | 'private'>('public')
  const [originalClaim, setOriginalClaim] = useState(false)
  const [allowCopy, setAllowCopy] = useState(true)
  const [aiGenerated, setAiGenerated] = useState(false)
  const [allowSave, setAllowSave] = useState(true)
  const [collection, setCollection] = useState('')
  const [collectionDesc, setCollectionDesc] = useState('')
  const [autoCreateCollection, setAutoCreateCollection] = useState(true)

  const [extInstalled, setExtInstalled] = useState<boolean | null>(null)
  const [extVersion, setExtVersion] = useState<string>('')
  const [task, setTask] = useState<XhsTaskState | null>(null)
  const [submitError, setSubmitError] = useState<string>('')
  const [saveNotice, setSaveNotice] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)
  const [saving, setSaving] = useState(false)

  // Reset platform on open
  useEffect(() => {
    if (!open) return
    setPlatform(initialPlatform)
    setSubmitError('')
    setSaveNotice('')
  }, [open, post.id, initialPlatform])

  // Load persisted publishConfig (or fallback copy.txt) when open or platform changes
  useEffect(() => {
    if (!open) return
    const savedPlat = post.publishConfig?.[platform]
    const fallbackCopy = platform === 'douyin' ? post.douyinCopy : platform === 'xhs' ? post.xhsCopy : undefined
    const effective = savedPlat || {
      ...defaultPlatformConfig(platform, post.title),
      title: fallbackCopy?.title || post.title || '',
      body: fallbackCopy?.body || '',
      hashtags: fallbackCopy?.hashtags || [],
    }

    setMode(
      platform === 'wechat'
        ? 'image'
        : initialVideoUrl
          ? 'video'
          : effective.mode || (post.videos.length > 0 ? 'video' : 'image'),
    )
    setTitle(effective.title || '')
    setBody(effective.body || '')
    setBodyHtml(effective.bodyHtml || '')
    setDigest(effective.digest || '')
    setAuthor(effective.author || '')
    setHashtags([...(effective.hashtags || [])])
    setTagInput('')
    setScheduleEnabled(Boolean(effective.scheduleEnabled && effective.scheduleTime))
    setScheduleInput(
      toDatetimeLocalValue(effective.scheduleTime || buildPresetScheduleTime('tonight19')),
    )
    setVisibility(effective.visibility || 'public')
    setOriginalClaim(Boolean(effective.originalClaim))
    setAllowCopy(effective.allowCopy !== false)
    setAiGenerated(Boolean(effective.aiGenerated))
    setAllowSave(effective.allowSave !== false)
    setCollection(effective.collection || '')
    setCollectionDesc(effective.collectionDesc || '')
    setAutoCreateCollection(effective.autoCreateCollection !== false)

    // 指定的视频不在时留空，不悄悄换成别的版本
    const preferredVideo =
      openedVideoUrl ||
      (missingVideo
        ? ''
        : post.videos.find((v) => isSameAsset(v.url, effective.videoUrl))?.url || ownVideos[0]?.url || '')
    setSelectedVideoUrl(preferredVideo)
    setShowAllAssets(false)
    setSelectedImageUrls(ownImages.slice(0, PLATFORM_META[platform].maxImages).map((f) => f.url))
  }, [open, platform, post.id, post.publishConfig?.updatedAt])

  const checkExtension = async () => {
    const info = await pingXhsExtension()
    setExtInstalled(info.installed)
    setExtVersion(info.version || '')
    if (info.task && info.task.postId === post.id) {
      setTask(info.task)
    }
  }

  useEffect(() => {
    if (!open) return
    checkExtension()
    const unsub = subscribeXhsExtensionEvents({
      onReady: (v) => {
        setExtInstalled(true)
        setExtVersion(v)
      },
      onStatus: (nextTask) => {
        setTask(nextTask)
      },
    })
    return unsub
  }, [open, post.id])

  if (!open) return null

  const toggleImage = (url: string) => {
    setSelectedImageUrls((prev) => {
      if (prev.includes(url)) return prev.filter((u) => u !== url)
      if (prev.length >= pInfo.maxImages) return prev
      return [...prev, url]
    })
  }

  const addTags = () => {
    const parsed = parseHashtagInput(tagInput)
    if (parsed.length === 0) return
    setHashtags((prev) => [...new Set([...prev, ...parsed])])
    setTagInput('')
  }

  const buildCurrentConfigForSave = (): PostPublishConfig => {
    const base: PostPublishConfig = {
      version: 1,
      xhs: post.publishConfig?.xhs || defaultPlatformConfig('xhs', post.title),
      douyin: post.publishConfig?.douyin || defaultPlatformConfig('douyin', post.title),
      wechat: post.publishConfig?.wechat || defaultPlatformConfig('wechat', post.title),
      bilibili: post.publishConfig?.bilibili || defaultPlatformConfig('bilibili', post.title),
      instagram: post.publishConfig?.instagram || defaultPlatformConfig('instagram', post.title),
      youtube: post.publishConfig?.youtube || defaultPlatformConfig('youtube', post.title),
      x: post.publishConfig?.x || defaultPlatformConfig('x', post.title),
    }
    const scheduleTime = scheduleEnabled ? fromDatetimeLocalValue(scheduleInput) : ''
    const existingPlat = base[platform] || defaultPlatformConfig(platform, post.title)
    base[platform] = {
      ...existingPlat,
      mode,
      title: title.trim(),
      body: body.trim(),
      hashtags,
      videoUrl: selectedVideoUrl || existingPlat.videoUrl || '',
      scheduleEnabled: Boolean(scheduleEnabled && scheduleTime),
      scheduleTime,
      visibility,
      ...(platform === 'xhs'
        ? {
            originalClaim,
            allowCopy,
            aiGenerated,
            collection: collection.trim(),
            collectionDesc: collectionDesc.trim(),
            autoCreateCollection,
          }
        : platform === 'wechat'
          ? { bodyHtml, digest: digest.trim(), author: author.trim() }
          : platform === 'douyin'
            ? {
                allowSave,
                collection: collection.trim(),
                collectionDesc: collectionDesc.trim(),
                autoCreateCollection,
              }
            : { allowSave }),
    }
    return base
  }

  const persistConfig = async () => {
    const saved = await savePublishConfigToServer(projectId, post.id, buildCurrentConfigForSave())
    onConfigSaved?.(saved)
    return saved
  }

  const handleSaveOnly = async () => {
    setSaving(true)
    setSubmitError('')
    setSaveNotice('')
    try {
      await persistConfig()
      setSaveNotice('已保存到 publish.json 与 copy.txt')
      setTimeout(() => setSaveNotice(''), 2200)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handlePublish = async () => {
    setSubmitError('')
    const files =
      mode === 'video'
        ? post.videos
            .filter((v) => v.url === selectedVideoUrl)
            .map((v) => ({ name: v.name, url: toAbsoluteUrl(v.url), size: v.size, kind: 'video' as const }))
        : allImages
            .filter((img) => selectedImageUrls.includes(img.url))
            .map((img) => ({ name: img.name, url: toAbsoluteUrl(img.url), size: img.size, kind: 'image' as const }))

    if (
      files.length === 0 &&
      !((platform === 'wechat' || platform === 'x') && (title.trim() || body.trim() || bodyHtml.trim()))
    ) {
      setSubmitError(mode === 'video' ? '请先选择 1 个要发布的视频' : `请至少选择 1 张图片（最多 ${pInfo.maxImages} 张）`)
      return
    }

    const scheduleTime = scheduleEnabled ? fromDatetimeLocalValue(scheduleInput) : ''
    const meta: PublishMeta = {
      visibility,
      ...(scheduleEnabled && scheduleTime ? { scheduleTime } : {}),
      ...(platform === 'xhs'
        ? {
            originalClaim,
            allowCopy,
            aiGenerated,
            ...(collection.trim()
              ? {
                  collection: collection.trim(),
                  collectionDesc: collectionDesc.trim(),
                  autoCreateCollection,
                }
              : {}),
          }
        : platform === 'wechat'
          ? { digest: digest.trim(), author: author.trim() }
          : platform === 'douyin'
            ? {
                allowSave,
                ...(collection.trim()
                  ? {
                      collection: collection.trim(),
                      collectionDesc: collectionDesc.trim(),
                      autoCreateCollection,
                    }
                  : {}),
              }
            : { allowSave }),
    }

    setSubmitting(true)
    try {
      // Auto-persist to publish.json so Studio UI & AI config always stay identical
      await persistConfig().catch(() => {})

      const savedCoverUrl = post.publishConfig?.[platform]?.coverUrl || ''
      const matchedCover =
        allImages.find((img) => isSameAsset(img.url, savedCoverUrl)) ||
        (savedCoverUrl
          ? {
              name: decodeURIComponent(savedCoverUrl.split('/').pop() || 'cover.jpg'),
              url: savedCoverUrl,
              size: 0,
              kind: 'image' as const,
            }
          : null) ||
        allImages.find((img) => img.subdir === platform && /竖版|3x4|vertical/i.test(img.name)) ||
        allImages.find((img) => img.subdir === platform) ||
        null

      const coverFile =
        (mode === 'video' || platform === 'wechat') && matchedCover
          ? {
              name: matchedCover.name,
              url: toAbsoluteUrl(matchedCover.url),
              size: matchedCover.size,
              kind: 'image' as const,
            }
          : null

      // B站（16:9 + 4:3）与抖音（竖 3:4 + 横 4:3）均支持双比例封面
      const landscapeUrl =
        (platform === 'bilibili' || platform === 'douyin') && mode === 'video'
          ? post.publishConfig?.[platform]?.coverUrlLandscape ||
            allImages.find((img) => img.subdir === platform && /横版|4x3|landscape/i.test(img.name))?.url ||
            ''
          : ''
      const coverFileLandscape =
        landscapeUrl && coverFile && landscapeUrl !== matchedCover?.url
          ? {
              name: decodeURIComponent(landscapeUrl.split('/').pop() || 'cover-4x3.jpg'),
              url: toAbsoluteUrl(landscapeUrl),
              size: allImages.find((img) => isSameAsset(img.url, landscapeUrl))?.size ?? 0,
              kind: 'image' as const,
            }
          : null

      const resp = await startXhsPublish({
        platform,
        mode,
        title: title.trim(),
        body: body.trim(),
        ...(platform === 'wechat' && bodyHtml ? { bodyHtml } : {}),
        hashtags,
        coverFile,
        coverFileLandscape,
        meta,
        files: platform === 'wechat' ? [] : files,
        projectId,
        postId: post.id,
      })
      if (!resp.ok) {
        setSubmitError(resp.error || '发送任务失败')
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : String(err))
      setExtInstalled(false)
    } finally {
      setSubmitting(false)
    }
  }

  const isRunning = Boolean(
    task &&
      [
        'opening_target',
        'opening_xhs',
        'checking_login',
        'streaming_opfs',
        'injecting_files',
        'filling_copy',
      ].includes(task.status),
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white"
              style={{ backgroundColor: pInfo.badgeColor }}
            >
              <Send className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold">发布到{pInfo.name}创作者中心</h3>
              <p className="text-[11px] text-muted-foreground">
                {projectName} · {post.id}
              </p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Scrollable Content */}
        <div className="space-y-4 overflow-y-auto px-5 py-4">
          {/* Platform Switcher & Mode Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-border bg-muted/60 p-1">
              {(
                [
                  ['xhs', '小红书'],
                  ['douyin', '抖音'],
                  ['wechat', '公众号'],
                  ['bilibili', 'B站'],
                  ['instagram', 'Instagram'],
                  ['youtube', 'YouTube'],
                  ['x', 'X'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPlatform(key)}
                  className={cn(
                    'cursor-pointer rounded-md px-3.5 py-1 text-xs font-medium transition-all',
                    platform === key ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-lg border border-border bg-muted/60 p-1">
              <button
                type="button"
                onClick={() => setMode('video')}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium',
                  mode === 'video' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground',
                )}
              >
                <Film className="h-3.5 w-3.5" />
                视频 ({videoCandidates.length})
              </button>
              <button
                type="button"
                onClick={() => setMode('image')}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium',
                  mode === 'image' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground',
                )}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                图文 ({imageCandidates.length})
              </button>
            </div>
          </div>

          {/* Extension connection status */}
          <div
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs',
              extInstalled
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200',
            )}
          >
            <div className="flex items-center gap-2">
              {extInstalled ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Plug className="h-4 w-4 shrink-0 text-amber-400" />
              )}
              <span>
                {extInstalled === null
                  ? '正在检测本地插件…'
                  : extInstalled
                    ? `已连接 Ooomni 发布助手（v${extVersion || '0.2.0'}）`
                    : '未检测到「Ooomni 发布助手」浏览器插件'}
              </span>
            </div>
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={checkExtension}>
              <RefreshCw className="h-3 w-3" />
              重新检测
            </Button>
          </div>

          {extInstalled === false && (
            <p className="text-xs text-muted-foreground">
              <a href="/extension" target="_blank" className="text-primary underline-offset-2 hover:underline">看怎么安装或更新插件</a>
              ，装好后回来点「重新检测」。
            </p>
          )}

          {/* Asset Picker */}
          {mode === 'video' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-muted-foreground">{pInfo.name}发布视频</label>
                {(showAllAssets || post.videos.length > ownVideos.length) && (
                  <button
                    type="button"
                    className="cursor-pointer text-[11px] text-primary hover:underline"
                    onClick={() => setShowAllAssets((v) => !v)}
                  >
                    {showAllAssets ? '只看本平台的' : `换成其他文件（${post.videos.length - ownVideos.length}）`}
                  </button>
                )}
              </div>
              {missingVideo && <p className="text-[11px] text-amber-400">指定的视频不在：{missingVideo}</p>}
              {videoCandidates.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  {post.videos.length > 0 ? `还没有给${pInfo.name}指定视频。` : '该期内容暂无成片视频，可切换为「图文」。'}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {videoCandidates.map((v) => {
                    const active = selectedVideoUrl === v.url
                    return (
                      <button
                        type="button"
                        key={v.url}
                        onClick={() => setSelectedVideoUrl(v.url)}
                        className={cn(
                          'flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition-all',
                          active
                            ? `${pInfo.ringClass} text-foreground`
                            : 'border-border bg-muted/20 text-muted-foreground hover:bg-muted/40',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                          <Badge variant={v.subdir === platform ? 'default' : 'secondary'}>
                            {assetFolderLabel(v.subdir)}
                          </Badge>
                          <span className="truncate font-mono">{v.name}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px]">{formatBytes(v.size)}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-muted-foreground">
                  选择图文图片（已选 {selectedImageUrls.length} / {pInfo.maxImages} 张）
                </label>
                {(showAllAssets || allImages.length > ownImages.length) && (
                  <button
                    type="button"
                    className="mr-3 ml-auto cursor-pointer text-[11px] text-primary hover:underline"
                    onClick={() => setShowAllAssets((v) => !v)}
                  >
                    {showAllAssets ? '只看本平台的' : `换成其他文件（${allImages.length - ownImages.length}）`}
                  </button>
                )}
                {imageCandidates.length > 0 && (
                  <button
                    type="button"
                    className="cursor-pointer text-[11px] text-primary hover:underline"
                    onClick={() =>
                      setSelectedImageUrls(
                        selectedImageUrls.length > 0 ? [] : imageCandidates.slice(0, pInfo.maxImages).map((i) => i.url),
                      )
                    }
                  >
                    {selectedImageUrls.length > 0 ? '清空选择' : `全选前 ${pInfo.maxImages} 张`}
                  </button>
                )}
              </div>
              {imageCandidates.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                  该期内容暂无图片素材。
                </div>
              ) : (
                <div className="grid max-h-40 grid-cols-4 gap-2 overflow-y-auto rounded-xl border border-border p-2">
                  {imageCandidates.map((img) => {
                    const idx = selectedImageUrls.indexOf(img.url)
                    const selected = idx >= 0
                    return (
                      <button
                        type="button"
                        key={img.url}
                        onClick={() => toggleImage(img.url)}
                        className={cn(
                          'group relative aspect-[3/4] cursor-pointer overflow-hidden rounded-lg border transition-all',
                          selected ? 'border-[#ff2442] ring-2 ring-[#ff2442]/40' : 'border-border opacity-75 hover:opacity-100',
                        )}
                      >
                        <img src={img.url} alt={img.name} className="h-full w-full object-cover" />
                        <span
                          className={cn(
                            'absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold',
                            selected ? 'bg-[#ff2442] text-white' : 'bg-black/60 text-white/70',
                          )}
                        >
                          {selected ? idx + 1 : '+'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Title */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-muted-foreground">
                作品标题（{pInfo.name}上限 {pInfo.maxTitle} 字）
              </label>
              <span
                className={cn(
                  'font-mono text-[11px]',
                  title.length > pInfo.maxTitle ? 'text-amber-400' : 'text-muted-foreground',
                )}
              >
                {title.length} / {pInfo.maxTitle}
              </span>
            </div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`输入${pInfo.name}标题`}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
            />
          </div>

          {/* Body */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">正文描述</label>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="输入正文内容…"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs leading-relaxed text-foreground outline-none focus:border-primary"
            />
          </div>

          {/* Hashtags */}
          <div className="space-y-1.5">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Hash className="h-3.5 w-3.5 text-primary" />
              话题标签（#Hashtags · {hashtags.length} 个）
            </label>
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-muted/20 p-2">
              {hashtags.length === 0 ? (
                <span className="text-[11px] text-muted-foreground">暂无标签</span>
              ) : (
                hashtags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs text-primary"
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => setHashtags((prev) => prev.filter((t) => t !== tag))}
                      className="cursor-pointer rounded-full p-0.5 hover:bg-primary/20"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault()
                    addTags()
                  }
                }}
                placeholder="输入标签回车添加，支持批量粘贴 #tag1 #tag2"
                className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary"
              />
              <Button size="sm" variant="secondary" type="button" onClick={addTags}>
                <Plus className="h-3.5 w-3.5" />
                添加
              </Button>
            </div>
          </div>

          {/* Publish Metadata Controls */}
          <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-3.5 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <CalendarClock className="h-3.5 w-3.5 text-primary" />
              定时发布与发布元信息
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={scheduleEnabled}
                    onChange={(e) => setScheduleEnabled(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#ff2442]"
                  />
                  <span>勾选官方「定时发布」</span>
                </label>
                {scheduleEnabled && (
                  <DateInput
                    withTime
                    label="定时发布时间"
                    value={scheduleInput}
                    onChange={setScheduleInput}
                    className="w-full text-xs"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] text-muted-foreground">谁可以看 / 可见范围</span>
                <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
                  {(
                    [
                      ['public', '公开'],
                      ['friends', '好友'],
                      ['private', '仅自己'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setVisibility(val)}
                      className={cn(
                        'cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium',
                        visibility === val ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 border-t border-border/60 pt-2.5">
              {platform === 'xhs' ? (
                <>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={originalClaim}
                      onChange={(e) => setOriginalClaim(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#ff2442]"
                    />
                    <span>开启「原创声明」</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={aiGenerated}
                      onChange={(e) => setAiGenerated(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#ff2442]"
                    />
                    <span>声明「笔记含AI合成内容」</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={allowCopy}
                      onChange={(e) => setAllowCopy(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#ff2442]"
                    />
                    <span>允许正文复制</span>
                  </label>
                </>
              ) : (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={allowSave}
                    onChange={(e) => setAllowSave(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#fe2c55]"
                  />
                  <span>允许他人保存视频/图片</span>
                </label>
              )}
            </div>

            {(platform === 'xhs' || platform === 'douyin') && (
              <div className="space-y-2 border-t border-border/60 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <FolderPlus className="h-3.5 w-3.5 text-primary" />
                    加入合集（选填 · 上限 20 字）
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={autoCreateCollection}
                      onChange={(e) => setAutoCreateCollection(e.target.checked)}
                      className={cn('h-3.5 w-3.5', platform === 'xhs' ? 'accent-[#ff2442]' : 'accent-[#fe2c55]')}
                    />
                    <span>没有该合集时自动创建</span>
                  </label>
                </div>
                <input
                  type="text"
                  maxLength={20}
                  value={collection}
                  onChange={(e) => setCollection(e.target.value)}
                  placeholder={`输入${pInfo.name}合集名（留空则不加入合集）`}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                />
                {Boolean(collection.trim()) && autoCreateCollection && (
                  <input
                    type="text"
                    maxLength={platform === 'xhs' ? 50 : 200}
                    value={collectionDesc}
                    onChange={(e) => setCollectionDesc(e.target.value)}
                    placeholder={`合集简介（选填，仅在自动新建合集时使用 · 上限 ${platform === 'xhs' ? 50 : 200} 字）`}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                  />
                )}
              </div>
            )}
          </div>

          {/* Live task progress */}
          {task && (
            <div className="rounded-xl border border-border bg-muted/40 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-medium">
                  {isRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#ff2442]" />
                  ) : task.status === 'ready_for_human' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  <span>{task.message}</span>
                </div>
                {isRunning && (
                  <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => cancelXhsPublish()}>
                    取消
                  </Button>
                )}
              </div>

              {task.status === 'streaming_opfs' && task.progress && (
                <div className="mt-2.5 space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-[#ff2442] transition-all"
                      style={{ width: `${task.progress.percent}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>
                      {formatBytes(task.progress.loadedBytes)} /{' '}
                      {task.progress.totalBytes ? formatBytes(task.progress.totalBytes) : '未知'}
                    </span>
                    <span>
                      {task.progress.percent}% · {task.progress.channel}
                    </span>
                  </div>
                </div>
              )}

              {task.status === 'login_required' && (
                <div className="mt-2.5">
                  <Button size="sm" onClick={() => resumeXhsPublish()}>
                    我已登录{task.platformName || pInfo.name}，继续注入素材
                  </Button>
                </div>
              )}
            </div>
          )}

          {saveNotice && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {saveNotice}
            </div>
          )}

          {submitError && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {submitError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3.5">
          <Button variant="outline" size="sm" disabled={saving} onClick={handleSaveOnly}>
            <Save className="h-3.5 w-3.5" />
            {saving ? '保存中…' : '仅保存配置'}
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              关闭
            </Button>
            <Button
              size="sm"
              disabled={submitting || isRunning || extInstalled === false}
              onClick={handlePublish}
              className={pInfo.btnClass}
            >
              {submitting || isRunning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {isRunning ? '正在流式传输…' : `保存并发送到${pInfo.name}`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
