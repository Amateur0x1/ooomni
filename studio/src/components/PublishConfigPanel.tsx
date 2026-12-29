import { PlatformLogo } from '@/components/PlatformLogo'
import { useEffect, useState } from 'react'
import {
  ArrowLeftRight,
  CalendarClock,
  Check,
  Copy,
  Film,
  FolderPlus,
  Hash,
  Image as ImageIcon,
  Plus,
  Save,
  Send,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { DateInput } from '@/components/ui/date-input'
import { PhonePublishPreview } from '@/components/PhonePublishPreview'
import { FolderPath } from '@/components/FolderPath'
import { cn } from '@/lib/utils'
import { useUnsaved } from '@/lib/live'
import { assetFolderLabel, isSameAsset, missingAssigned, otherAssets, platformAssets } from '@/lib/platformAssets'
import type { PublishPlatform } from '@/lib/xhsExtensionBridge'
import {
  buildPresetScheduleTime,
  composeBodyWithHashtags,
  defaultPlatformConfig,
  fromDatetimeLocalValue,
  parseHashtagInput,
  savePublishConfigToServer,
  toDatetimeLocalValue,
  type PlatformPublishConfig,
  type PostPublishConfig,
} from '@/lib/publishConfig'

interface MediaCandidate {
  name: string
  subdir: string
  url: string
  size?: number
  kind: 'video' | 'image' | 'audio' | 'text' | 'other'
}

interface PublishConfigPanelProps {
  platform: PublishPlatform
  projectId: string
  postId: string
  account: { name: string; iconUrl: string | null }
  postTitle: string
  videos: MediaCandidate[]
  covers: MediaCandidate[]
  rawFiles: MediaCandidate[]
  initialConfig?: PostPublishConfig
  onSaved: (nextConfig: PostPublishConfig) => void
  onOpenPublishDialog: (platform: PublishPlatform) => void
}

const COVER_LABELS: Record<PublishPlatform, { label: string; landscape: boolean }> = {
  xhs: { label: '小红书封面（3:4）', landscape: false },
  douyin: { label: '抖音竖版封面（3:4）', landscape: false },
  wechat: { label: '公众号封面（2.35:1）', landscape: true },
  bilibili: { label: 'B站封面（16:9）', landscape: true },
  youtube: { label: 'YouTube 封面（16:9）', landscape: true },
  instagram: { label: 'Instagram 封面（9:16）', landscape: false },
  x: { label: 'X 封面（16:9）', landscape: true },
}

export const PLATFORM_LIMITS = {
  xhs: { name: '小红书', maxTitle: 20, btnClass: 'bg-[#ff2442] text-white hover:bg-[#e11d38]' },
  douyin: { name: '抖音', maxTitle: 30, btnClass: 'bg-[#fe2c55] text-white hover:bg-[#e11d48]' },
  wechat: { name: '微信公众号', maxTitle: 64, btnClass: 'bg-[#07c160] text-white hover:bg-[#06ad56]' },
  bilibili: { name: 'B站', maxTitle: 80, btnClass: 'bg-[#fb7299] text-white hover:bg-[#e85f86]' },
  instagram: { name: 'Instagram', maxTitle: 100, btnClass: 'bg-[#e1306c] text-white hover:bg-[#c8235a]' },
  youtube: { name: 'YouTube', maxTitle: 100, btnClass: 'bg-[#ff0000] text-white hover:bg-[#cc0000]' },
  x: { name: 'X (Twitter)', maxTitle: 280, btnClass: 'bg-[#1d9bf0] text-white hover:bg-[#1a8cd8]' },
} as const

function ShowAllToggle({ showAll, hidden, onToggle }: { showAll: boolean; hidden: number; onToggle: () => void }) {
  if (!showAll && hidden <= 0) return null
  return (
    <button type="button" onClick={onToggle} className="cursor-pointer text-[11px] text-primary hover:underline">
      {showAll ? '只看本平台的' : `换成其他文件（${hidden}）`}
    </button>
  )
}

export function PublishConfigPanel({
  platform,
  projectId,
  postId,
  account,
  postTitle,
  videos,
  covers,
  rawFiles,
  initialConfig,
  onSaved,
  onOpenPublishDialog,
}: PublishConfigPanelProps) {
  const buildConfig = (src?: PostPublishConfig): PostPublishConfig => ({
    version: 1,
    persisted: src?.persisted ?? false,
    updatedAt: src?.updatedAt,
    xhs: src?.xhs ? { ...src.xhs, hashtags: [...(src.xhs.hashtags || [])] } : defaultPlatformConfig('xhs', postTitle),
    douyin: src?.douyin
      ? { ...src.douyin, hashtags: [...(src.douyin.hashtags || [])] }
      : defaultPlatformConfig('douyin', postTitle),
    wechat: src?.wechat
      ? { ...src.wechat, hashtags: [...(src.wechat.hashtags || [])] }
      : defaultPlatformConfig('wechat', postTitle),
    bilibili: src?.bilibili
      ? { ...src.bilibili, hashtags: [...(src.bilibili.hashtags || [])] }
      : defaultPlatformConfig('bilibili', postTitle),
    instagram: src?.instagram
      ? { ...src.instagram, hashtags: [...(src.instagram.hashtags || [])] }
      : defaultPlatformConfig('instagram', postTitle),
    youtube: src?.youtube
      ? { ...src.youtube, hashtags: [...(src.youtube.hashtags || [])] }
      : defaultPlatformConfig('youtube', postTitle),
    x: src?.x
      ? { ...src.x, hashtags: [...(src.x.hashtags || [])] }
      : defaultPlatformConfig('x', postTitle),
  })

  const [config, setConfig] = useState<PostPublishConfig>(() => buildConfig(initialConfig))
  const [tagInput, setTagInput] = useState('')
  const [dirty, setDirty] = useState(false)
  useUnsaved(`${projectId}/${postId}`, dirty)
  const [saving, setSaving] = useState(false)
  const [saveNotice, setSaveNotice] = useState<string>('')
  const [copiedPreview, setCopiedPreview] = useState(false)
  const [showAllVideos, setShowAllVideos] = useState(false)
  const [showAllCovers, setShowAllCovers] = useState(false)

  useEffect(() => {
    setShowAllVideos(false)
    setShowAllCovers(false)
  }, [projectId, postId, platform])

  useEffect(() => {
    setConfig(buildConfig(initialConfig))
    setTagInput('')
    setDirty(false)
    setSaveNotice('')
  }, [projectId, postId, initialConfig?.updatedAt])

  const current = config[platform] || defaultPlatformConfig(platform, postTitle)
  const pMeta = PLATFORM_LIMITS[platform]

  const patchPlatform = (patch: Partial<PlatformPublishConfig>) => {
    setConfig((prev) => ({
      ...prev,
      [platform]: { ...(prev[platform] || defaultPlatformConfig(platform, postTitle)), ...patch },
    }))
    setDirty(true)
    setSaveNotice('')
  }

  const addHashtagsFromInput = () => {
    const parsed = parseHashtagInput(tagInput)
    if (parsed.length === 0) return
    const next = [...new Set([...(current.hashtags || []), ...parsed])]
    patchPlatform({ hashtags: next })
    setTagInput('')
  }

  const removeHashtag = (tag: string) => {
    patchPlatform({ hashtags: (current.hashtags || []).filter((t) => t !== tag) })
  }

  const syncFromOtherPlatform = () => {
    const other: PublishPlatform = platform === 'xhs' ? 'douyin' : 'xhs'
    const src = config[other]
    if (!src) return
    patchPlatform({
      title: src.title,
      body: src.body,
      hashtags: [...(src.hashtags || [])],
      scheduleEnabled: src.scheduleEnabled,
      scheduleTime: src.scheduleTime,
      visibility: src.visibility,
      collection: src.collection || '',
      collectionDesc: src.collectionDesc || '',
      autoCreateCollection: src.autoCreateCollection !== false,
    })
  }

  const handleSave = async () => {
    setSaving(true)
    setSaveNotice('')
    try {
      const saved = await savePublishConfigToServer(projectId, postId, config)
      setConfig(saved)
      setDirty(false)
      setSaveNotice('已同步写入 publish.json 与 copy.txt')
      onSaved(saved)
      setTimeout(() => setSaveNotice(''), 2600)
    } catch (err) {
      setSaveNotice(err instanceof Error ? err.message : '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveAndPublish = async () => {
    if (dirty) {
      try {
        const saved = await savePublishConfigToServer(projectId, postId, config)
        setConfig(saved)
        setDirty(false)
        onSaved(saved)
      } catch (err) {
        setSaveNotice(err instanceof Error ? err.message : '保存失败')
        return
      }
    }
    onOpenPublishDialog(platform)
  }

  const composedPreview = composeBodyWithHashtags(current.body, current.hashtags)

  const allCovers = (() => {
    const all = [...covers, ...rawFiles.filter((f) => f.kind === 'image')]
    const seen = new Set<string>()
    return all.filter((f) => {
      if (seen.has(f.url)) return false
      seen.add(f.url)
      return true
    })
  })()
  // 默认只列本平台指定的和本平台文件夹里的，其他版本要点开才看得到
  const folderCovers = allCovers.filter((c) => c.subdir === platform)

  const defaultPortraitCover =
    folderCovers.find((c) => /竖版|3x4|vertical/i.test(c.name))?.url || folderCovers[0]?.url || null

  const defaultLandscapeCover =
    (platform === 'bilibili' && folderCovers.find((c) => /4x3/i.test(c.name))?.url) ||
    folderCovers.find((c) => /横版|4x3|16x9|landscape/i.test(c.name))?.url ||
    null

  const activeCoverUrl = current.coverUrl || defaultPortraitCover
  const activeCoverUrlLandscape = current.coverUrlLandscape || defaultLandscapeCover
  const ownCovers = platformAssets(allCovers, platform, [current.coverUrl])
  const coverCandidates = showAllCovers ? otherAssets(allCovers, platform) : ownCovers
  const landscapeCandidates = showAllCovers
    ? otherAssets(allCovers, platform)
    : allCovers.filter((c) => isSameAsset(c.url, activeCoverUrlLandscape))
  const ownVideos = platformAssets(videos, platform, [current.videoUrl])
  const sortedVideos = showAllVideos ? otherAssets(videos, platform) : ownVideos
  const missingVideo = missingAssigned(videos, current.videoUrl)
  // 指定的文件不在时不要悄悄换成别的
  const activeVideoUrl = missingVideo
    ? null
    : videos.find((v) => isSameAsset(v.url, current.videoUrl))?.url || ownVideos[0]?.url || null

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <div>
            <div className="flex items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-sm"><PlatformLogo platform={platform} className="h-5 w-5" />{assetFolderLabel(platform)}</CardTitle>
              {dirty && (
                <Badge variant="outline" className="border-amber-500/40 text-[10px] text-amber-400">
                  有未保存修改
                </Badge>
              )}
            </div>
            <FolderPath projectId={projectId} postId={postId} folder={platform} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(platform === 'xhs' || platform === 'douyin') && (
              <Button size="sm" variant="ghost" onClick={syncFromOtherPlatform} className="text-xs">
                <ArrowLeftRight className="h-3.5 w-3.5" />
                用{platform === 'xhs' ? '抖音' : '小红书'}的文案
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={saving} onClick={handleSave}>
              <Save className="h-3.5 w-3.5" />
              {saving ? '保存中…' : '保存配置'}
            </Button>
            <Button size="sm" className={pMeta.btnClass} onClick={handleSaveAndPublish}>
              <Send className="h-3.5 w-3.5" />
              发送到{pMeta.name}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {saveNotice && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {saveNotice}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left: Structured Editor */}
            <div className="space-y-4 lg:col-span-7">
              {/* Title */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-foreground">
                    {pMeta.name}标题（上限 {pMeta.maxTitle} 字）
                  </label>
                  <span
                    className={cn(
                      'font-mono text-[11px]',
                      current.title.length > pMeta.maxTitle ? 'text-amber-400' : 'text-muted-foreground',
                    )}
                  >
                    {current.title.length} / {pMeta.maxTitle}
                  </span>
                </div>
                <input
                  type="text"
                  value={current.title}
                  onChange={(e) => patchPlatform({ title: e.target.value })}
                  placeholder={`输入${pMeta.name}标题`}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-primary"
                />
              </div>

              {/* Body */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-foreground">正文内容</label>
                  <span className="font-mono text-[11px] text-muted-foreground">{current.body.length} 字</span>
                </div>
                <textarea
                  rows={7}
                  value={current.body}
                  onChange={(e) => patchPlatform({ body: e.target.value })}
                  placeholder="输入正文内容…"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs leading-relaxed text-foreground outline-none focus:border-primary"
                />
              </div>

              {/* Hashtags Visual Chip Editor */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <Hash className="h-3.5 w-3.5 text-primary" />
                    话题标签（#Hashtags · 共 {current.hashtags.length} 个）
                  </label>
                </div>

                <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-muted/20 p-2.5">
                  {current.hashtags.length === 0 ? (
                    <span className="text-[11px] text-muted-foreground">暂无标签</span>
                  ) : (
                    current.hashtags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs text-primary"
                      >
                        #{tag}
                        <button
                          type="button"
                          onClick={() => removeHashtag(tag)}
                          className="cursor-pointer rounded-full p-0.5 hover:bg-primary/20"
                          title="移除标签"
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
                        addHashtagsFromInput()
                      }
                    }}
                    placeholder="输入标签如：独立开发 #日常（回车添加）"
                    className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                  />
                  <Button size="sm" variant="secondary" type="button" onClick={addHashtagsFromInput}>
                    <Plus className="h-3.5 w-3.5" />
                    添加
                  </Button>
                </div>
              </div>

              {/* Video Picker */}
              {videos.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                      <Film className="h-3.5 w-3.5 text-primary" />
                      {pMeta.name}发布视频
                    </label>
                    <ShowAllToggle
                      showAll={showAllVideos}
                      hidden={videos.length - ownVideos.length}
                      onToggle={() => setShowAllVideos((v) => !v)}
                    />
                  </div>
                  {missingVideo ? (
                    <p className="text-[11px] text-amber-400">指定的视频不在：{missingVideo}</p>
                  ) : (
                    ownVideos.length === 0 && (
                      <p className="text-[11px] text-muted-foreground">还没有给{pMeta.name}指定视频</p>
                    )
                  )}
                  <div className="space-y-1.5">
                    {sortedVideos.map((v) => {
                      const selected = isSameAsset(activeVideoUrl, v.url)
                      const sizeLabel = v.size
                        ? v.size >= 1024 * 1024 * 1024
                          ? `${(v.size / (1024 * 1024 * 1024)).toFixed(2)} GB`
                          : `${(v.size / (1024 * 1024)).toFixed(1)} MB`
                        : ''
                      return (
                        <button
                          key={v.url}
                          type="button"
                          onClick={() => patchPlatform({ videoUrl: v.url })}
                          className={cn(
                            'flex w-full cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-all',
                            selected
                              ? 'border-[#ff2442] bg-[#ff2442]/10 text-foreground'
                              : 'border-border bg-muted/20 text-muted-foreground hover:bg-muted/40',
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Badge variant={selected ? 'default' : 'secondary'}>
                              {assetFolderLabel(v.subdir)}
                            </Badge>
                            <span className="truncate font-mono text-foreground">{v.name}</span>
                          </div>
                          {sizeLabel && <span className="shrink-0 font-mono text-[11px]">{sizeLabel}</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Cover Picker */}
              {allCovers.length > 0 && (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                        <ImageIcon className="h-3.5 w-3.5 text-primary" />
                        {COVER_LABELS[platform].label}
                      </label>
                      <ShowAllToggle
                        showAll={showAllCovers}
                        hidden={allCovers.length - ownCovers.length}
                        onToggle={() => setShowAllCovers((v) => !v)}
                      />
                    </div>
                    {ownCovers.length === 0 && (
                      <p className="text-[11px] text-muted-foreground">还没有给{pMeta.name}指定封面</p>
                    )}
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {coverCandidates.map((img) => {
                        const selected = isSameAsset(activeCoverUrl, img.url)
                        const isLandscape = COVER_LABELS[platform].landscape
                        return (
                          <button
                            key={img.url}
                            type="button"
                            onClick={() => patchPlatform({ coverUrl: img.url })}
                            className={cn(
                              'relative shrink-0 cursor-pointer overflow-hidden rounded-lg border transition-all',
                              isLandscape ? 'h-[72px] w-32' : 'h-24 w-[72px]',
                              selected
                                ? 'border-primary ring-2 ring-primary/40'
                                : 'border-border opacity-75 hover:opacity-100',
                            )}
                            title={`${img.subdir}/${img.name}`}
                          >
                            <img src={img.url} alt={img.name} className="h-full w-full object-cover" />
                            <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1 py-0.5 text-[9px] text-white">
                              {img.name}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {(platform === 'douyin' || platform === 'bilibili') && (
                    <div className="space-y-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                        <ImageIcon className="h-3.5 w-3.5 text-[#fe2c55]" />
                        {platform === 'bilibili' ? 'B站首页推荐封面（4:3）' : '抖音横版封面（4:3）'}
                      </label>
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {landscapeCandidates.map((img) => {
                          const selected = isSameAsset(activeCoverUrlLandscape, img.url)
                          return (
                            <button
                              key={`land_${img.url}`}
                              type="button"
                              onClick={() => patchPlatform({ coverUrlLandscape: img.url })}
                              className={cn(
                                'relative h-[72px] w-24 shrink-0 cursor-pointer overflow-hidden rounded-lg border transition-all',
                                selected
                                  ? 'border-[#fe2c55] ring-2 ring-[#fe2c55]/40'
                                  : 'border-border opacity-75 hover:opacity-100',
                              )}
                              title={`${img.subdir}/${img.name}`}
                            >
                              <img src={img.url} alt={img.name} className="h-full w-full object-cover" />
                              <span className="absolute inset-x-0 bottom-0 truncate bg-black/65 px-1 py-0.5 text-[9px] text-white">
                                {img.name}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Schedule & Metadata Card */}
              <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <CalendarClock className="h-3.5 w-3.5 text-primary" />
                    定时发布时间
                  </span>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={current.scheduleEnabled}
                      onChange={(e) => {
                        const enabled = e.target.checked
                        patchPlatform({
                          scheduleEnabled: enabled,
                          scheduleTime:
                            enabled && !current.scheduleTime
                              ? buildPresetScheduleTime('tonight19')
                              : current.scheduleTime,
                        })
                      }}
                      className="h-3.5 w-3.5 accent-[#ff2442]"
                    />
                    <span>启用定时发布</span>
                  </label>
                </div>

                {current.scheduleEnabled && (
                  <div className="space-y-2">
                    <DateInput
                      withTime
                      label="定时发布时间"
                      value={toDatetimeLocalValue(current.scheduleTime)}
                      onChange={(v) => patchPlatform({ scheduleTime: fromDatetimeLocalValue(v) })}
                      className="w-full text-xs"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['plus2h', '+2 小时'],
                          ['tonight19', '今晚 19:00'],
                          ['tomorrow9', '明早 09:00'],
                          ['tomorrow19', '明晚 19:00'],
                        ] as const
                      ).map(([preset, label]) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() =>
                            patchPlatform({
                              scheduleEnabled: true,
                              scheduleTime: buildPresetScheduleTime(preset),
                            })
                          }
                          className="cursor-pointer rounded-md border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground hover:border-primary hover:text-foreground"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
                  <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
                    {(
                      [
                        ['public', '公开'],
                        ['friends', '好友可见'],
                        ['private', '仅自己可见'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => patchPlatform({ visibility: val })}
                        className={cn(
                          'cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium',
                          current.visibility === val
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {platform === 'xhs' ? (
                      <>
                        <label className="flex cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(current.originalClaim)}
                            onChange={(e) => patchPlatform({ originalClaim: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#ff2442]"
                          />
                          <span>原创声明</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={current.allowCopy !== false}
                            onChange={(e) => patchPlatform({ allowCopy: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#ff2442]"
                          />
                          <span>允许复制</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(current.aiGenerated)}
                            onChange={(e) => patchPlatform({ aiGenerated: e.target.checked })}
                            className="h-3.5 w-3.5 accent-[#ff2442]"
                          />
                          <span>笔记含AI合成内容</span>
                        </label>
                      </>
                    ) : platform === 'wechat' ? (
                      <div className="grid w-full gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={current.author || ''}
                          onChange={(e) => patchPlatform({ author: e.target.value })}
                          placeholder="作者名（如：账号名）"
                          className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-[#07c160]"
                        />
                        <input
                          type="text"
                          value={current.digest || ''}
                          onChange={(e) => patchPlatform({ digest: e.target.value })}
                          placeholder="公众号摘要（选填，最多 120 字）"
                          className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-[#07c160]"
                        />
                      </div>
                    ) : platform === 'douyin' ? (
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={current.allowSave !== false}
                          onChange={(e) => patchPlatform({ allowSave: e.target.checked })}
                          className="h-3.5 w-3.5 accent-[#fe2c55]"
                        />
                        <span>允许他人保存</span>
                      </label>
                    ) : null}
                  </div>
                </div>

                {(platform === 'xhs' || platform === 'douyin') && (
                  <div className="space-y-2 border-t border-border/60 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 font-medium text-foreground">
                        <FolderPlus className="h-3.5 w-3.5 text-primary" />
                        加入合集（选填 · 上限 20 字）
                      </label>
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={current.autoCreateCollection !== false}
                          onChange={(e) => patchPlatform({ autoCreateCollection: e.target.checked })}
                          className={cn(
                            'h-3.5 w-3.5',
                            platform === 'xhs' ? 'accent-[#ff2442]' : 'accent-[#fe2c55]',
                          )}
                        />
                        <span>没有该合集时自动创建</span>
                      </label>
                    </div>
                    <input
                      type="text"
                      maxLength={20}
                      value={current.collection || ''}
                      onChange={(e) => patchPlatform({ collection: e.target.value })}
                      placeholder={`输入${pMeta.name}合集名（留空则不加入合集）`}
                      className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                    />
                    {Boolean((current.collection || '').trim()) && current.autoCreateCollection !== false && (
                      <input
                        type="text"
                        maxLength={platform === 'xhs' ? 50 : 200}
                        value={current.collectionDesc || ''}
                        onChange={(e) => patchPlatform({ collectionDesc: e.target.value })}
                        placeholder={`合集简介（选填，仅在自动新建合集时使用 · 上限 ${platform === 'xhs' ? 50 : 200} 字）`}
                        className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-primary"
                      />
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Authentic Phone Preview or WeChat Article Preview */}
            <div className="flex flex-col items-center space-y-3 lg:col-span-5">
              {platform === 'wechat' ? (
                <div className="w-full max-w-[390px] overflow-hidden rounded-2xl border border-border bg-[#ffffff] text-[#302e2a] shadow-sm">
                  <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-center text-[11px] font-medium text-neutral-500">
                    微信公众号文章预览
                  </div>
                  <div className="max-h-[580px] overflow-y-auto px-5 py-5">
                    <h2 className="mb-2 font-serif text-xl font-medium leading-snug text-[#302e2a]">
                      {current.title || '未命名公众号文章'}
                    </h2>
                    <div className="mb-4 text-xs text-[#726e66]">
                      {current.author || account.name}
                    </div>
                    {current.bodyHtml ? (
                      <div
                        className="wechat-preview-body"
                        dangerouslySetInnerHTML={{ __html: current.bodyHtml }}
                      />
                    ) : (
                      <div className="whitespace-pre-wrap text-sm leading-relaxed text-[#302e2a]">
                        {current.body || '暂无正文内容'}
                      </div>
                    )}
                  </div>
                </div>
              ) : platform === 'xhs' || platform === 'douyin' ? (
                <PhonePublishPreview
                  account={account}
                  platform={platform}
                  title={current.title}
                  body={current.body}
                  hashtags={current.hashtags}
                  coverUrl={activeCoverUrl}
                  coverUrlLandscape={activeCoverUrlLandscape}
                  videoUrl={activeVideoUrl}
                  visibility={current.visibility}
                  scheduleEnabled={current.scheduleEnabled}
                  scheduleTime={current.scheduleTime}
                />
              ) : (
                <div className="w-full max-w-[390px] overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                  <div className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    <span>{pMeta.name}发布预览</span>
                    <span className="font-mono text-[10px]">
                      {COVER_LABELS[platform].landscape ? '16:9' : '9:16'}
                    </span>
                  </div>
                  <div className="space-y-3 p-4">
                    {activeVideoUrl && current.mode !== 'image' ? (
                      <video
                        key={activeVideoUrl}
                        src={activeVideoUrl}
                        poster={activeCoverUrl || undefined}
                        controls
                        playsInline
                        preload="none"
                        className={cn(
                          'w-full rounded-xl border border-border bg-black object-contain',
                          COVER_LABELS[platform].landscape ? 'aspect-video' : 'aspect-[9/16]',
                        )}
                      />
                    ) : activeCoverUrl ? (
                      <div
                        className={cn(
                          'w-full overflow-hidden rounded-xl border border-border bg-black',
                          COVER_LABELS[platform].landscape ? 'aspect-video' : 'aspect-[4/5]',
                        )}
                      >
                        <img src={activeCoverUrl} alt={`${pMeta.name}封面`} className="h-full w-full object-cover" />
                      </div>
                    ) : (
                      <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                        暂无封面或视频预览
                      </div>
                    )}
                    {current.title && (
                      <h3 className="text-sm font-semibold leading-snug text-foreground">{current.title}</h3>
                    )}
                    <p className="max-h-48 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                      {composedPreview || '暂无正文 / 简介内容'}
                    </p>
                  </div>
                </div>
              )}

              <Button
                size="sm"
                variant="ghost"
                className="text-xs text-muted-foreground"
                onClick={async () => {
                  if (platform === 'wechat' && current.bodyHtml && typeof ClipboardItem !== 'undefined') {
                    try {
                      await navigator.clipboard.write([
                        new ClipboardItem({
                          'text/html': new Blob([current.bodyHtml], { type: 'text/html' }),
                          'text/plain': new Blob([current.body || ''], { type: 'text/plain' }),
                        }),
                      ])
                      setCopiedPreview(true)
                      setTimeout(() => setCopiedPreview(false), 1500)
                      return
                    } catch {
                      // fallback to plain text below
                    }
                  }
                  navigator.clipboard.writeText(`${current.title}\n\n${composedPreview}`.trim())
                  setCopiedPreview(true)
                  setTimeout(() => setCopiedPreview(false), 1500)
                }}
              >
                {copiedPreview ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedPreview
                  ? platform === 'wechat' && current.bodyHtml
                    ? '已复制富文本排版（可直接 Ctrl/Cmd+V 贴进公众号）'
                    : '已复制完整文案'
                  : platform === 'wechat' && current.bodyHtml
                    ? '一键复制公众号富文本排版'
                    : '一键复制完整文案（标题+正文+#标签）'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
