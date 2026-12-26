import { HOME } from '@/lib/workspace'
import { useState } from 'react'
import { CalendarClock, CheckCircle2, Image as ImageIcon, Plus } from 'lucide-react'
import { titleWithoutId, type SidebarAccount } from '@/components/AppSidebar'
import { NewPostDialog } from '@/components/NewPostDialog'
import { PlatformLogos } from '@/components/PlatformLogo'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { PLATFORMS } from '@/lib/platformAssets'
import type { PostPublishConfig } from '@/lib/publishConfig'
import type { ResearchReport } from '@/lib/research'
import { toDateKey, type ScheduleItem } from '@/lib/schedule'

interface HomeFile {
  subdir: string
  url: string
}
export interface HomePost {
  id: string
  title: string
  summary: string
  publishConfig?: PostPublishConfig
  videos: HomeFile[]
  covers: HomeFile[]
}
export interface HomeAccount extends SidebarAccount {
  project: { id: string; name: string }
  profile: { bio: string; positioning: string; audience: string }
  posts: HomePost[]
  schedule: ScheduleItem[]
  research: ResearchReport[]
}

export function coverOf(post: HomePost) {
  const assigned = PLATFORMS.map((p) => post.publishConfig?.[p]?.coverUrl).find(Boolean)
  return assigned || post.covers[0]?.url || ''
}

// 有成片、封面或文案的平台
export function platformsOf(post: Pick<HomePost, 'publishConfig' | 'videos' | 'covers'>) {
  return PLATFORMS.filter((p) => {
    const cfg = post.publishConfig?.[p]
    return cfg?.videoUrl || cfg?.coverUrl || cfg?.body || cfg?.bodyHtml || [...post.videos, ...post.covers].some((f) => f.subdir === p)
  })
}

export function AccountHome({ account, onOpenPost, onCreated }: { account: HomeAccount; onOpenPost: (postId: string) => void; onCreated: (postId: string) => Promise<void> }) {
  const [creating, setCreating] = useState(false)
  const ideas = account.schedule.filter((s) => s.status !== 'published' && !account.posts.some((p) => p.id === s.id))
  const today = toDateKey(new Date())
  const next = account.schedule
    .filter((s) => s.date && s.date >= today && s.status !== 'published')
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))[0]
  const published = account.posts.filter((p) => p.publishConfig?.status === 'published').length

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-bold tracking-tight">创作与发布</h1>
        <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{HOME}/media/{account.id}/posts</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" />
          新建作品
        </Button>
      </div>

      <dl className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr]">
        {[
          { label: '作品', value: account.posts.length },
          { label: '标记为已发布', value: published },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-border bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</dd>
          </div>
        ))}
        <div className="min-w-0 rounded-xl border border-border bg-card px-4 py-3">
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarClock className="h-3.5 w-3.5" />
            下一条
          </dt>
          <dd className="mt-1.5 truncate text-sm font-medium">
            {next ? `${next.date.slice(5).replace('-', '/')} ${next.time || ''}　${next.title}` : '还没有排期'}
          </dd>
        </div>
      </dl>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">作品</h2>
        {account.posts.length === 0 ? (
          <Card className="p-12 text-center text-sm text-muted-foreground">
            还没有作品。点右上角「新建作品」开始第一条。
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {account.posts.map((post) => {
              const cover = coverOf(post)
              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onOpenPost(post.id)}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-muted/60">
                    {cover ? (
                      <img src={cover} alt="" loading="lazy" className="h-full w-full object-contain" />
                    ) : (
                      <ImageIcon className="h-8 w-8 text-muted-foreground/40" />
                    )}
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-black/65 px-1.5 py-0.5 font-mono text-[11px] text-white">
                      {post.id}
                    </span>
                    {post.publishConfig?.status === 'published' && (
                      <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" />
                        已发布
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-3.5">
                    <span className="line-clamp-2 text-sm font-semibold leading-snug">{titleWithoutId(post) || post.id}</span>
                    {post.summary && <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{post.summary}</span>}
                    <span className="mt-auto pt-1">
                      <PlatformLogos platforms={platformsOf(post)} className="h-[18px] w-[18px]" />
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {creating && <NewPostDialog accountId={account.id} ideas={ideas} onCreated={onCreated} onClose={() => setCreating(false)} />}
    </div>
  )
}
