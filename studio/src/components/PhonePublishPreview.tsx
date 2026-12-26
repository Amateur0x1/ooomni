import { useState } from 'react'
import {
  CalendarClock,
  ChevronLeft,
  Heart,
  Menu,
  MessageCircle,
  Music,
  Play,
  Plus,
  Search,
  Share2,
  Star,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PublishPlatform } from '@/lib/xhsExtensionBridge'

interface PhonePublishPreviewProps {
  account: { name: string; iconUrl: string | null }
  platform: PublishPlatform
  title: string
  body: string
  hashtags: string[]
  coverUrl?: string | null
  coverUrlLandscape?: string | null
  videoUrl?: string | null
  visibility: 'public' | 'friends' | 'private'
  scheduleEnabled: boolean
  scheduleTime: string
}

const VISIBILITY_TEXT: Record<'public' | 'friends' | 'private', string> = {
  public: '公开可见',
  friends: '仅好友可见',
  private: '仅自己可见',
}

export function PhonePublishPreview({
  account,
  platform,
  title,
  body,
  hashtags,
  coverUrl,
  coverUrlLandscape,
  videoUrl,
  visibility,
  scheduleEnabled,
  scheduleTime,
}: PhonePublishPreviewProps) {
  const [previewMode, setPreviewMode] = useState<'note' | 'cover'>('note')
  const [playingVideo, setPlayingVideo] = useState(false)

  const tagLine = hashtags.map((t) => `#${t}`).join(' ')
  const displayTitle = title.trim() || '示例笔记标题'
  const statusMeta =
    scheduleEnabled && scheduleTime
      ? `定时 ${scheduleTime.slice(5)} · ${VISIBILITY_TEXT[visibility]}`
      : `编辑于 刚刚 · ${VISIBILITY_TEXT[visibility]}`

  return (
    <div className="flex flex-col items-center">
      {/* Top Pill Switcher: 笔记预览 / 封面预览 */}
      <div className="mb-3 inline-flex rounded-full border border-border bg-muted/70 p-1">
        <button
          type="button"
          onClick={() => setPreviewMode('note')}
          className={cn(
            'cursor-pointer rounded-full px-4 py-1 text-xs font-medium transition-all',
            previewMode === 'note'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {platform === 'xhs' ? '笔记预览' : '作品预览'}
        </button>
        <button
          type="button"
          onClick={() => setPreviewMode('cover')}
          className={cn(
            'cursor-pointer rounded-full px-4 py-1 text-xs font-medium transition-all',
            previewMode === 'cover'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          封面预览
        </button>
      </div>

      {/* Phone Frame */}
      <div className="relative w-[290px] overflow-hidden rounded-[36px] border-[6px] border-zinc-700 bg-black shadow-2xl">
        {/* ================= XIAOHONGSHU ================= */}
        {platform === 'xhs' && previewMode === 'note' && (
          <div className="flex h-[560px] flex-col bg-black text-white">
            {/* Status Bar */}
            <div className="flex items-center justify-between px-5 pt-2.5 pb-1 text-[11px] font-semibold">
              <span>9:41</span>
              <div className="flex items-center gap-1.5 text-[10px] opacity-90">
                <span>5G</span>
                <span className="inline-block h-2.5 w-5 rounded-[3px] border border-white/80 p-[1px]">
                  <span className="block h-full w-3/4 rounded-[1px] bg-white" />
                </span>
              </div>
            </div>

            {/* Top Nav */}
            <div className="flex items-center justify-between px-3.5 py-2">
              <ChevronLeft className="h-5 w-5 text-white/90" />
              <Search className="h-4 w-4 text-white/90" />
            </div>

            {/* Video / Cover Center Stage */}
            <div
              className="relative flex flex-1 cursor-pointer items-center justify-center overflow-hidden bg-zinc-950"
              onClick={() => {
                if (videoUrl) setPlayingVideo((p) => !p)
              }}
            >
              {playingVideo && videoUrl ? (
                <video
                  src={videoUrl}
                  autoPlay
                  loop
                  controls
                  playsInline
                  className="max-h-full max-w-full object-contain"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : coverUrl ? (
                <>
                  <img src={coverUrl} alt="封面" className="h-full w-full object-contain" />
                  {videoUrl && (
                    <div className="absolute flex h-12 w-12 items-center justify-center rounded-full bg-black/45 backdrop-blur-xs">
                      <Play className="ml-0.5 h-6 w-6 fill-white text-white" />
                    </div>
                  )}
                </>
              ) : videoUrl ? (
                <>
                  <video src={videoUrl} muted playsInline className="max-h-full max-w-full object-contain" />
                  <div className="absolute flex h-12 w-12 items-center justify-center rounded-full bg-black/45 backdrop-blur-xs">
                    <Play className="ml-0.5 h-6 w-6 fill-white text-white" />
                  </div>
                </>
              ) : (
                <span className="text-xs text-zinc-500">暂无视频或封面</span>
              )}
            </div>

            {/* Author + Copy Overlay */}
            <div className="space-y-1.5 bg-gradient-to-t from-black via-black/95 to-black/75 px-3.5 pt-2.5 pb-2">
              <div className="flex items-center gap-2">
                {account.iconUrl ? (
                  <img src={account.iconUrl} alt="" className="h-6 w-6 rounded-full object-cover" />
                ) : (
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-rose-300 to-amber-200 text-[11px] font-semibold text-zinc-800">
                    {account.name.slice(0, 1)}
                  </div>
                )}
                <span className="text-xs font-semibold">{account.name}</span>
                <span className="rounded-full bg-[#ff2442] px-2.5 py-0.5 text-[10px] font-medium text-white">
                  关注
                </span>
              </div>

              <p className="line-clamp-1 text-xs font-semibold text-white">{displayTitle}</p>
              {(body.trim() || tagLine) && (
                <p className="line-clamp-2 text-[11px] leading-snug text-white/80">
                  {body.trim()}
                  {tagLine ? <span className="ml-1 text-sky-300">{tagLine}</span> : null}
                </p>
              )}

              <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                {scheduleEnabled && scheduleTime && <CalendarClock className="h-3 w-3 text-[#ff2442]" />}
                <span>{statusMeta}</span>
              </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-black px-3.5 py-2.5 text-[10px] text-white/80">
              <div className="flex-1 rounded-full bg-white/10 px-3 py-1.5 text-zinc-400">说点什么...</div>
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-0.5">
                  <Heart className="h-3.5 w-3.5" />
                  点赞
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <Star className="h-3.5 w-3.5" />
                  收藏
                </span>
                <span className="inline-flex items-center gap-0.5">
                  <MessageCircle className="h-3.5 w-3.5" />
                  评论
                </span>
              </div>
            </div>
            <div className="flex justify-center bg-black pb-1.5">
              <div className="h-1 w-24 rounded-full bg-white/70" />
            </div>
          </div>
        )}

        {platform === 'xhs' && previewMode === 'cover' && (
          <div className="flex h-[560px] flex-col bg-zinc-50 text-zinc-900">
            {/* Status Bar */}
            <div className="flex items-center justify-between bg-white px-5 pt-2.5 pb-1 text-[11px] font-semibold">
              <span>9:41</span>
              <div className="flex items-center gap-1.5 text-[10px]">
                <span>5G</span>
                <span className="inline-block h-2.5 w-5 rounded-[3px] border border-zinc-800 p-[1px]">
                  <span className="block h-full w-3/4 rounded-[1px] bg-zinc-900" />
                </span>
              </div>
            </div>

            {/* Top Tabs */}
            <div className="flex items-center justify-between bg-white px-3.5 py-1.5 text-xs">
              <Menu className="h-4 w-4 text-zinc-600" />
              <div className="flex items-center gap-4">
                <span className="text-zinc-400">关注</span>
                <span className="border-b-2 border-[#ff2442] pb-0.5 font-semibold text-zinc-900">发现</span>
                <span className="text-zinc-400">附近</span>
              </div>
              <Search className="h-4 w-4 text-zinc-600" />
            </div>

            {/* Channel Pills */}
            <div className="flex items-center gap-3 overflow-hidden border-b border-zinc-100 bg-white px-3.5 py-1.5 text-[11px] text-zinc-400">
              <span className="font-semibold text-zinc-900">推荐</span>
              <span>直播</span>
              <span>短剧</span>
              <span>科技</span>
              <span>穿搭</span>
              <span>动漫</span>
            </div>

            {/* 2-Column Discovery Masonry */}
            <div className="grid flex-1 grid-cols-2 gap-1.5 overflow-hidden p-1.5">
              {/* Left Column: Real Note Card + Placeholder */}
              <div className="flex flex-col gap-1.5">
                <div className="overflow-hidden rounded-lg bg-white shadow-xs">
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-zinc-900">
                    {coverUrl ? (
                      <img src={coverUrl} alt="封面预览" className="h-full w-full object-cover" />
                    ) : videoUrl ? (
                      <video src={videoUrl} muted playsInline className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-zinc-400">
                        请选择封面图
                      </div>
                    )}
                    {videoUrl && (
                      <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/50 text-white">
                        <Play className="ml-0.5 h-2.5 w-2.5 fill-white" />
                      </span>
                    )}
                  </div>
                  <div className="p-2">
                    <p className="line-clamp-2 text-[11px] font-medium leading-snug text-zinc-900">
                      {displayTitle}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[9px] text-zinc-400">
                      <span className="truncate">{account.name}</span>
                      <span className="inline-flex shrink-0 items-center gap-0.5">
                        <Heart className="h-2.5 w-2.5" /> 0
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-hidden rounded-lg bg-white">
                  <div className="h-28 bg-zinc-200/80" />
                  <div className="p-2">
                    <p className="text-[10px] text-zinc-500">示例笔记标题2</p>
                  </div>
                </div>
              </div>

              {/* Right Column: Placeholders */}
              <div className="flex flex-col gap-1.5">
                <div className="overflow-hidden rounded-lg bg-white">
                  <div className="h-44 bg-zinc-200/80" />
                  <div className="p-2">
                    <p className="text-[10px] font-medium text-zinc-600">示例笔记标题1</p>
                    <div className="mt-1 flex items-center justify-between text-[9px] text-zinc-400">
                      <span>用户名</span>
                      <span>♡ 0</span>
                    </div>
                  </div>
                </div>
                <div className="flex-1 overflow-hidden rounded-lg bg-white">
                  <div className="h-36 bg-zinc-200/80" />
                  <div className="p-2">
                    <p className="text-[10px] text-zinc-500">示例笔记标题3</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Nav */}
            <div className="flex items-center justify-around border-t border-zinc-200 bg-white px-3 py-2 text-[11px] text-zinc-500">
              <span className="font-semibold text-zinc-900">首页</span>
              <span>市集</span>
              <span className="flex h-6 w-8 items-center justify-center rounded-lg bg-[#ff2442] text-white">
                <Plus className="h-4 w-4" />
              </span>
              <span>消息</span>
              <span>我</span>
            </div>
            <div className="flex justify-center bg-white pb-1.5">
              <div className="h-1 w-24 rounded-full bg-zinc-900" />
            </div>
          </div>
        )}

        {/* ================= DOUYIN ================= */}
        {platform === 'douyin' && previewMode === 'note' && (
          <div className="relative flex h-[560px] flex-col bg-zinc-950 text-white">
            {/* Full-bleed background media */}
            <div
              className="relative flex flex-1 cursor-pointer items-center justify-center overflow-hidden bg-zinc-950"
              onClick={() => {
                if (videoUrl) setPlayingVideo((p) => !p)
              }}
            >
              {/* Status Bar Overlay */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between px-5 pt-2.5 text-[11px] font-semibold">
                <span>9:41</span>
                <div className="flex items-center gap-3 text-xs font-medium text-white/70">
                  <span>关注</span>
                  <span className="border-b-2 border-white pb-0.5 font-semibold text-white">推荐</span>
                </div>
                <Search className="h-4 w-4 text-white/80" />
              </div>

              {playingVideo && videoUrl ? (
                <video
                  src={videoUrl}
                  autoPlay
                  loop
                  controls
                  playsInline
                  className="h-full w-full object-contain"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : coverUrl ? (
                <>
                  <img src={coverUrl} alt="抖音封面" className="h-full w-full object-cover opacity-90" />
                  {videoUrl && (
                    <div className="absolute flex h-12 w-12 items-center justify-center rounded-full bg-black/35">
                      <Play className="ml-0.5 h-6 w-6 fill-white/85 text-white/85" />
                    </div>
                  )}
                </>
              ) : videoUrl ? (
                <>
                  <video src={videoUrl} muted playsInline className="h-full w-full object-contain" />
                  <div className="absolute flex h-12 w-12 items-center justify-center rounded-full bg-black/35">
                    <Play className="ml-0.5 h-6 w-6 fill-white/85 text-white/85" />
                  </div>
                </>
              ) : (
                <span className="text-xs text-zinc-500">暂无视频或封面</span>
              )}

              {/* Right-side Interaction Column (Authentic Douyin style) */}
              <div className="pointer-events-none absolute right-2.5 bottom-4 z-10 flex flex-col items-center gap-3.5 text-[10px]">
                <div className="relative">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full border border-white bg-gradient-to-br from-rose-300 to-amber-200 text-base">
                    {account.iconUrl ? <img src={account.iconUrl} alt="" className="h-full w-full rounded-full object-cover" /> : account.name.slice(0, 1)}
                  </div>
                  <span className="absolute -bottom-1.5 left-1/2 flex h-4 w-4 -translate-x-1/2 items-center justify-center rounded-full bg-[#fe2c55] text-[10px] font-bold text-white">
                    +
                  </span>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <Heart className="h-6 w-6 fill-white text-white" />
                  <span>赞</span>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <MessageCircle className="h-6 w-6 fill-white text-white" />
                  <span>评论</span>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <Star className="h-6 w-6 fill-white text-white" />
                  <span>收藏</span>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <Share2 className="h-5 w-5 text-white" />
                  <span>分享</span>
                </div>
                <div className="flex h-8 w-8 items-center justify-center rounded-full border-4 border-zinc-800 bg-zinc-900">
                  <Music className="h-3.5 w-3.5 text-white" />
                </div>
              </div>

              {/* Bottom-left Author + Title + Hashtags */}
              <div className="pointer-events-none absolute right-14 bottom-3 left-3 z-10 space-y-1 bg-gradient-to-t from-black/75 via-black/35 to-transparent p-1.5 rounded-lg">
                <div className="text-xs font-semibold">@{account.name}</div>
                <p className="line-clamp-2 text-[11px] leading-snug text-white/95">
                  {displayTitle}
                  {body.trim() ? ` ${body.trim()}` : ''}
                </p>
                {tagLine && <p className="line-clamp-1 text-[11px] font-medium text-amber-300">{tagLine}</p>}
                <div className="flex items-center gap-1 text-[10px] text-white/75">
                  <Music className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {scheduleEnabled && scheduleTime
                      ? `定时发布 ${scheduleTime.slice(5)}`
                      : `${account.name}创作的原声`}
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Dark Tab Bar */}
            <div className="flex items-center justify-around border-t border-white/10 bg-black px-3 py-2 text-[11px] text-zinc-400">
              <span className="font-semibold text-white">首页</span>
              <span>朋友</span>
              <span className="flex h-6 w-8 items-center justify-center rounded-md border border-white/40 text-white">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <span>消息</span>
              <span>我</span>
            </div>
            <div className="flex justify-center bg-black pb-1.5">
              <div className="h-1 w-24 rounded-full bg-white/70" />
            </div>
          </div>
        )}

        {platform === 'douyin' && previewMode === 'cover' && (
          <div className="flex h-[560px] flex-col bg-[#161823] text-white">
            {/* Status Bar */}
            <div className="flex items-center justify-between px-5 pt-2.5 pb-1 text-[11px] font-semibold">
              <span>9:41</span>
              <span className="text-[10px] text-zinc-400">5G</span>
            </div>

            {/* Profile Mini Header */}
            <div className="flex items-center gap-3 px-4 py-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/20 bg-gradient-to-br from-rose-300 to-amber-200 text-lg">
                {account.iconUrl ? <img src={account.iconUrl} alt="" className="h-full w-full rounded-full object-cover" /> : account.name.slice(0, 1)}
              </div>
              <div>
                <div className="text-xs font-semibold">{account.name}</div>
                <div className="text-[10px] text-zinc-400">抖音主页封面墙预览（3:4 裁切）</div>
              </div>
            </div>

            {/* Douyin Landscape 4:3 Card Preview */}
            <div className="px-3 pt-2 pb-1.5">
              <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400">
                <span>横版封面（4:3 推荐/PC端）</span>
                <span className="text-[#fe2c55]">4:3</span>
              </div>
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-zinc-900 ring-1 ring-white/15">
                {coverUrlLandscape ? (
                  <img src={coverUrlLandscape} alt="抖音横版封面" className="h-full w-full object-cover" />
                ) : coverUrl ? (
                  <img src={coverUrl} alt="抖音横版封面兜底" className="h-full w-full object-cover opacity-70" />
                ) : (
                  <div className="flex h-full items-center justify-center text-[10px] text-zinc-500">
                    未选择 4:3 横版封面
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 py-1.5">
                  <p className="line-clamp-1 text-[10px] font-medium text-white">{displayTitle}</p>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="flex items-center justify-between border-b border-white/10 px-3 pt-1 text-[11px]">
              <div className="flex items-center gap-5">
                <span className="border-b-2 border-[#face15] pb-1 font-semibold text-white">作品</span>
                <span className="pb-1 text-zinc-400">喜欢</span>
              </div>
              <span className="pb-1 text-[10px] text-zinc-400">竖版封面 3:4</span>
            </div>

            {/* 3-Column Douyin Profile Grid */}
            <div className="grid flex-1 grid-cols-3 gap-0.5 overflow-hidden p-0.5">
              {/* Slot 1: Real 3:4 Portrait Cover */}
              <div className="relative aspect-[3/4] overflow-hidden bg-zinc-900 ring-1 ring-[#fe2c55]">
                {coverUrl ? (
                  <img src={coverUrl} alt="抖音竖版封面预览" className="h-full w-full object-cover" />
                ) : videoUrl ? (
                  <video src={videoUrl} muted playsInline className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-[9px] text-zinc-500">选竖版</div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5">
                  <p className="line-clamp-2 text-[9px] leading-tight text-white">{displayTitle}</p>
                  <div className="mt-0.5 flex items-center gap-0.5 text-[8px] text-white/80">
                    <Heart className="h-2.5 w-2.5" /> 0
                  </div>
                </div>
              </div>

              {/* Placeholders */}
              {[1, 2].map((n) => (
                <div key={n} className="relative aspect-[3/4] bg-white/5">
                  <div className="absolute bottom-1.5 left-1.5 text-[8px] text-zinc-500">♡ 0</div>
                </div>
              ))}
            </div>

            {/* Bottom Dark Tab Bar */}
            <div className="flex items-center justify-around border-t border-white/10 bg-black px-3 py-2 text-[11px] text-zinc-400">
              <span>首页</span>
              <span>朋友</span>
              <span className="flex h-6 w-8 items-center justify-center rounded-md border border-white/40 text-white">
                <Plus className="h-3.5 w-3.5" />
              </span>
              <span>消息</span>
              <span className="font-semibold text-white">我</span>
            </div>
            <div className="flex justify-center bg-black pb-1.5">
              <div className="h-1 w-24 rounded-full bg-white/70" />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
