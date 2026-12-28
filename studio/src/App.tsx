import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Music,
  Play,
  Sparkles,
  Pencil,
  Trash2,
  Video,
  Volume2,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { COMMAND, HOME } from '@/lib/workspace'
import { XhsPublishDialog } from '@/components/XhsPublishDialog'
import { NewAccount } from '@/components/NewAccount'
import { ExtensionPage } from '@/components/ExtensionPage'
import { useExtension } from '@/lib/useExtension'
import { PublishConfigPanel } from '@/components/PublishConfigPanel'
import { CalendarView } from '@/components/CalendarView'
import { AccountHome } from '@/components/AccountHome'
import { PlatformLogo } from '@/components/PlatformLogo'
import { formatNumber, formatTime } from '@/lib/analytics'
import { ConnectorsPage } from '@/components/ConnectorsPage'
import { FinancePage } from '@/components/FinancePage'
import { ResearchPage } from '@/components/ResearchPage'
import { TopicsPage } from '@/components/TopicsPage'
import { saveReferenceAccounts, type ResearchReport } from '@/lib/research'
import { Markdown } from '@/components/Markdown'
import { useLive } from '@/lib/live'
import { useSyncJobs } from '@/lib/syncJobs'
import { Dashboard } from '@/components/Dashboard'
import { StarterButton } from '@/components/StarterButton'
import { SkillsPage, type SkillItem } from '@/components/SkillsPage'
import { OwnerSelect } from '@/components/OwnerSelect'
import { AppSidebar, titleWithoutId, type SidebarView } from '@/components/AppSidebar'
import { loadAnalytics } from '@/lib/analytics'
import { boundPlatforms } from '@/lib/useAnalytics'
import type { ScheduleItem } from '@/lib/schedule'
import type { PostPublishConfig } from '@/lib/publishConfig'
import type { PublishPlatform } from '@/lib/xhsExtensionBridge'
import { assetFolderLabel, PLATFORMS, REFERENCE_PLATFORMS, type ReferencePlatform } from '@/lib/platformAssets'
import { VoicesPage } from '@/components/VoicesPage'
import { WorkPanel } from '@/components/WorkPanel'
import {
  buildAssetsPath,
  type AssetTab,
  buildCalendarPath,
  buildCreatePath,
  buildProjectPath,
  buildSkillsPath,
  buildVoicesPath,
  buildReferencesPath,
  buildConnectorsPath,
  buildFinancePath,
  buildResearchPath,
  buildTopicsPath,
  type PostTab,
  useStudioRoute,
} from '@/lib/router'

interface MediaFile {
  name: string
  subdir: string
  ext: string
  size: number
  mtimeMs: number
  kind: 'video' | 'image' | 'audio' | 'text' | 'other'
  url: string
}

interface PostItem {
  id: string
  title: string
  summary: string
  goals: string[]
  draft: string
  xhsCopy?: { title: string; body: string; hashtags?: string[]; raw: string }
  douyinCopy?: { title: string; body: string; hashtags?: string[]; raw: string }
  publishConfig?: PostPublishConfig
  videos: MediaFile[]
  covers: MediaFile[]
  rawVideos: MediaFile[]
  rawFiles: MediaFile[]
  counts: { videos: number; covers: number; raw: number; work?: number }
}

interface ProjectItem {
  id: string
  name: string
  repoPath: string | null
  iconUrl: string | null
  previewCover: string | null
  profile: { bio: string; positioning: string; audience: string }
  project: { id: string; name: string }
  counts: { posts: number; videos: number; covers: number }
  posts: PostItem[]
  schedule: ScheduleItem[]
  research: ResearchReport[]
}

interface LibraryAsset {
  name: string
  key: string
  category: Exclude<AssetTab, 'all'>
  catalogued: boolean
  account: string // '' 是公共的
  title: string
  tags: string[]
  use: string[]
  mood: string[]
  note: string
  license: string
  usedIn: string[]
  duration: number | null
  width: number | null
  height: number | null
  sourceUrl: string
  sourceTags: string[]
  size: number
  url: string
}

const ASSET_TABS: { id: AssetTab; label: string; Icon: typeof Music }[] = [
  { id: 'all', label: '全部', Icon: Layers },
  { id: 'sfx', label: '音效', Icon: Volume2 },
  { id: 'bgm', label: '音乐', Icon: Music },
  { id: 'image', label: '图片', Icon: ImageIcon },
  { id: 'video', label: '视频', Icon: Video },
]

// Every tag that a filter chip or search can match: what it is, what it is for, how it feels.
const allTags = (a: LibraryAsset) => [...(a.tags || []), ...(a.use || []), ...(a.mood || [])]
const splitTags = (s: string) => s.split(/[\s,，、]+/).map((t) => t.trim()).filter(Boolean)

interface MarketReference {
  id: string
  entryName: string
  title: string
  category: string
  kind: 'image' | 'video' | 'text' | 'audio' | 'other'
  file: string | null
  size: number
  url: string | null
  posterUrl?: string | null
  pageUrl?: string
  source: string
  platform?: ReferencePlatform | null
  author?: string
  text?: string
  publishedAt?: string
  capturedAt?: string
  stats?: Record<string, number> | null // 抓的时候帖子上显示的数字
  accounts?: string[] // 归哪些账号；空的就是还没归
  tags: string[]
  takeaways: string[]
  notes: string
  docName?: string | null
  docContent?: string | null
  extras?: string[]
  createdAt: string
}

const REF_STATS: [string, string][] = [['views', '播放'], ['likes', '点赞'], ['collects', '收藏'], ['comments', '评论'], ['shares', '转发'], ['coins', '投币'], ['danmaku', '弹幕']]

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// 这个平台有没有东西：文件夹里有文件，或写过文案、指定过素材
function platformHasContent(post: PostItem, platform: PublishPlatform): boolean {
  const cfg = post.publishConfig?.[platform]
  return Boolean(
    cfg?.videoUrl ||
      cfg?.coverUrl ||
      cfg?.body ||
      cfg?.bodyHtml ||
      [...post.videos, ...post.covers].some((f) => f.subdir === platform),
  )
}

function defaultTabForPost(post: PostItem | null | undefined): PostTab {
  if (!post) return 'xhs'
  return PLATFORMS.find((p) => platformHasContent(post, p)) || (hasWork(post) ? 'raw' : 'xhs')
}

// 创作专区里有没有东西
function hasWork(post: PostItem): boolean {
  return Boolean(post.draft || post.counts.work || post.rawFiles.length)
}

export default function App() {
  const { route, navigate } = useStudioRoute()
  const [dark, setDark] = useState(true)
  const [loading, setLoading] = useState(true)
  const [openItem, setOpenItem] = useState<string | null>(null) // 日历上点了一条历史，数据页要打开它
  const clearOpenItem = useCallback(() => setOpenItem(null), [])
  const [projects, setProjects] = useState<ProjectItem[]>([])
  const [assets, setAssets] = useState<LibraryAsset[]>([])
  const [marketReferences, setMarketReferences] = useState<MarketReference[]>([])
  const [lightbox, setLightbox] = useState<string | null>(null)
  const [refPlatform, setRefPlatform] = useState<ReferencePlatform | null>(null) // 参考页只看哪个平台
  const [activeRef, setActiveRef] = useState<MarketReference | null>(null)
  const [xhsDialogOpen, setXhsDialogOpen] = useState(false)
  const [publishPlatform, setPublishPlatform] = useState<PublishPlatform>('xhs')

  const topView = route.view
  const accountRoute = route.view === 'projects' || route.view === 'calendar' || route.view === 'create' || route.view === 'topics' || route.view === 'research' || route.view === 'finance' || route.view === 'connectors' || (route.view === 'references' && route.projectId !== null)
  const activeProjectId = route.view === 'projects' ? route.projectId : null
  const activePostId = route.view === 'projects' ? route.postId : null
  const refCategory = route.view === 'references' ? route.category : '全部'
  const refTag = route.view === 'references' ? route.tag : '全部'
  const refQuery = route.view === 'references' ? route.q : ''
  const assetTab = route.view === 'assets' ? route.assetTab : 'all'
  const assetOwner = route.view === 'assets' ? route.owner : null
  const activeTag = route.view === 'assets' ? route.tag : '全部'
  const assetQuery = route.view === 'assets' ? route.q : ''

  const [serverStale, setServerStale] = useState(false)
  const extension = useExtension()
  const [hideTip, setHideTip] = useState(() => localStorage.getItem('studio-extension-tip') || '')
  const [skills, setSkills] = useState<SkillItem[]>([])
  const [aiVoice, setAiVoice] = useState(false)
  const [voices, setVoices] = useState<{ name: string; account: string }[]>([])

  const loadData = async () => {
    setLoading(true)
    window.dispatchEvent(new Event('studio:refresh'))
    try {
      const res = await fetch('/api/projects', { cache: 'no-store' })
      const data = await res.json()
      // 旧后台没有 project，先当作同名项目
      setProjects((data.projects || []).map((p: ProjectItem) => ({ ...p, research: p.research || [], profile: p.profile || { bio: '', positioning: '', audience: '' }, project: p.project || { id: p.id, name: p.name } })))
      setSkills(data.skills || [])
      setVoices(data.voices || [])
      setAiVoice(Boolean(data.aiVoice))
      setAssets(data.assets || [])
      // 旧后台没有 assets 这一项：不是没有素材，是后台要重启
      setServerStale(!data.assets || !data.skills || Boolean(data.stale))
      setMarketReferences(data.marketReferences || [])
    } finally {
      setLoading(false)
    }
  }
  useSyncJobs()
  const { offline, updateReady } = useLive(() => void loadData().catch(() => {}))

  useEffect(() => {
    loadData()
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  const activeProject = projects.find((p) => p.id === activeProjectId) || null
  // 没指定作品时是账号首页
  const activePost = activeProject?.posts.find((p) => p.id === activePostId) || null

  // 素材和 Skills 不分账号，侧边栏继续显示刚才选的那个；「/」是全部账号
  const [lastAccount, setLastAccount] = useState(() => localStorage.getItem('studio-account') || '')
  const libraryOwner = route.view === 'assets' || route.view === 'skills' || route.view === 'voices' ? route.owner : null
  const routeAccount = accountRoute ? route.projectId : libraryOwner || lastAccount
  const account = projects.find((p) => p.id === routeAccount) || null

  useEffect(() => {
    if (route.view === 'assets' || route.view === 'skills' || route.view === 'voices') {
      if (!route.owner) return
      setLastAccount(route.owner)
      localStorage.setItem('studio-account', route.owner)
      return
    }
    if (route.view === 'extension' || (route.view === 'references' && !route.projectId)) return
    setLastAccount(route.projectId || '')
    if (route.projectId) localStorage.setItem('studio-account', route.projectId)
  }, [route])

  // 打开 Studio 直接进上次那个账号的数据；之后点「全部账号」才停在 /
  const landing = useRef(window.location.pathname === '/')
  useEffect(() => {
    if (!landing.current || projects.length === 0) return
    landing.current = false
    const first = projects.find((p) => p.id === localStorage.getItem('studio-account')) || projects.find((p) => p.posts.length > 0) || projects[0]
    navigate(buildProjectPath(first.id), { replace: true })
  }, [projects, navigate])

  // 日历一次只看一个账号：没选就用第一个有排期的
  useEffect(() => {
    if (route.view !== 'calendar' || route.projectId || projects.length === 0) return
    const first = projects.find((p) => p.schedule.length > 0) || projects[0]
    navigate(buildCalendarPath(first.id, route.month), { replace: true })
  }, [route, projects, navigate])

  // 参考也是按账号看；旧地址 /references 转到刚才那个账号
  useEffect(() => {
    if (route.view !== 'references' || route.projectId || projects.length === 0) return
    const first = projects.find((p) => p.id === lastAccount) || projects[0]
    navigate(buildReferencesPath(first.id, { category: route.category, tag: route.tag, q: route.q }), { replace: true })
  }, [route, projects, lastAccount, navigate])
  const accountRefs = marketReferences.filter((r) => !account || !r.accounts?.length || r.accounts.includes(account.id))
  // 侧边栏上「连接器」旁边的数字；连接器页和数据页有变化时会发 studio:bound
  const [bound, setBound] = useState<{ projectId: string; count: number } | null>(null)
  const accountId = account?.id
  useEffect(() => {
    if (!accountId) return
    let alive = true
    loadAnalytics(accountId).then((d) => alive && setBound({ projectId: accountId, count: boundPlatforms(d).length }), () => {})
    const onBound = (e: Event) => setBound((e as CustomEvent<{ projectId: string; count: number }>).detail)
    window.addEventListener('studio:bound', onBound)
    return () => {
      alive = false
      window.removeEventListener('studio:bound', onBound)
    }
  }, [accountId])
  const setSchedule = (pid: string, schedule: ScheduleItem[]) => setProjects((prev) => prev.map((p) => (p.id === pid ? { ...p, schedule } : p)))

  const selectAccount = (id: string | null) => {
    if (id && route.view === 'calendar') navigate(buildCalendarPath(id, route.month))
    else if (id && route.view === 'topics') navigate(buildTopicsPath(id))
    else if (id && route.view === 'connectors') navigate(buildConnectorsPath(id))
    else if (id && route.view === 'finance') navigate(buildFinancePath(id))
    else if (id && route.view === 'research') navigate(buildResearchPath(id))
    else if (id && route.view === 'references') navigate(buildReferencesPath(id))
    else if (id && route.view === 'assets' && route.owner) navigate(buildAssetsPath(route.assetTab, { owner: id }))
    else if (id && route.view === 'voices' && route.owner) navigate(buildVoicesPath(id))
    else if (id && route.view === 'skills' && route.owner) navigate(buildSkillsPath(null, id))
    else if (id && (route.view === 'create' || activePost)) navigate(buildCreatePath(id))
    else navigate(buildProjectPath(id))
  }
  const openView = (view: SidebarView) => {
    if (view === 'projects') navigate(buildProjectPath(account?.id || null))
    else if (view === 'extension') navigate('/extension')
    else if (view === 'create') navigate(account ? buildCreatePath(account.id) : '/')
    else if (view === 'topics') navigate(account ? buildTopicsPath(account.id) : '/')
    else if (view === 'connectors') navigate(account ? buildConnectorsPath(account.id) : '/')
    else if (view === 'finance') navigate(account ? buildFinancePath(account.id) : '/')
    else if (view === 'research') navigate(account ? buildResearchPath(account.id) : '/')
    else if (view === 'voices') navigate(buildVoicesPath())
    else if (view === 'ownVoices') navigate(buildVoicesPath(account?.id))
    else if (view === 'skills') navigate(buildSkillsPath())
    else if (view === 'ownSkills') navigate(buildSkillsPath(null, account?.id))
    else if (view === 'ownAssets') navigate(buildAssetsPath('all', { owner: account?.id }))
    else if (view === 'calendar') navigate(buildCalendarPath(account?.id))
    else navigate(view === 'references' ? buildReferencesPath(account?.id || null) : buildAssetsPath())
  }
  const openPost = (proj: { id: string }, postId: string) => {
    const post = projects.find((p) => p.id === proj.id)?.posts.find((p) => p.id === postId)
    navigate(buildProjectPath(proj.id, postId, defaultTabForPost(post)))
  }
  const postTab: PostTab =
    route.view === 'projects' && route.postTab
      ? route.postTab
      : defaultTabForPost(activePost)

  useEffect(() => {
    if (route.view === 'calendar') {
      document.title = 'Ooomni · 发布日历'
    } else if (route.view === 'topics') {
      document.title = 'Ooomni · 灵感与选题'
    } else if (route.view === 'connectors') {
      document.title = 'Ooomni · 连接器'
    } else if (route.view === 'extension') {
      document.title = 'Ooomni · 浏览器插件'
    } else if (route.view === 'finance') {
      document.title = 'Ooomni · 财务'
    } else if (route.view === 'research') {
      document.title = 'Ooomni · 调研'
    } else if (route.view === 'references') {
      document.title = 'Ooomni · 参考'
    } else if (route.view === 'assets') {
      document.title = 'Ooomni · 素材'
    } else if (route.view === 'voices') {
      document.title = 'Ooomni · 音色'
    } else if (route.view === 'skills') {
      document.title = 'Ooomni · Skills'
    } else if (route.view === 'create') {
      document.title = 'Ooomni · 创作与发布'
    } else if (activeProject) {
      document.title = activePost
        ? `Ooomni · ${activeProject.name} / ${activePost.id}`
        : `Ooomni · ${activeProject.name}`
    } else {
      document.title = 'Ooomni · 全部账号'
    }
  }, [route, activeProject?.name, activePost?.id])

  const handlePublishConfigSaved = (projectId: string, postId: string, nextConfig: PostPublishConfig) => {
    setProjects((prev) =>
      prev.map((proj) =>
        proj.id !== projectId
          ? proj
          : {
              ...proj,
              posts: proj.posts.map((p) => (p.id !== postId ? p : { ...p, publishConfig: nextConfig })),
            },
      ),
    )
  }

  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState({ title: '', tags: '', use: '', mood: '', note: '', account: '' })

  const startEdit = (a: LibraryAsset) => {
    setEditingKey(a.key)
    setEditDraft({
      title: a.title,
      tags: a.tags.join(' '),
      use: a.use.join(' '),
      mood: a.mood.join(' '),
      note: a.note,
      account: a.account || '',
    })
  }

  const saveEdit = async (a: LibraryAsset) => {
    const body = {
      key: a.key,
      title: editDraft.title,
      tags: splitTags(editDraft.tags),
      use: splitTags(editDraft.use),
      mood: splitTags(editDraft.mood),
      note: editDraft.note,
      account: editDraft.account,
    }
    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      alert(data.error || '保存失败')
      return
    }
    setAssets((prev) =>
      prev.map((x) =>
        x.key === a.key ? { ...x, title: body.title, tags: body.tags, use: body.use, mood: body.mood, note: body.note, account: body.account } : x,
      ),
    )
    setEditingKey(null)
  }

  const deleteAudio = async (asset: LibraryAsset) => {
    await fetch(
      `/api/audio/${encodeURIComponent(asset.category)}/${encodeURIComponent(asset.name)}`,
      { method: 'DELETE' },
    )
    setAssets((prev) => prev.filter((a) => a.url !== asset.url))
  }

  const assignSkill = async (skill: SkillItem, owner: string) => {
    const res = await fetch('/api/skills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: skill.path, account: owner }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      window.alert(`没存上：${data.error || '请重启 Studio 再试'}`)
      return
    }
    setSkills((prev) => prev.map((s) => (s.path === skill.path ? { ...s, account: owner } : s)))
    navigate(buildSkillsPath(skill.name, owner || null), { replace: true })
  }

  const assignReference = async (ref: MarketReference, accounts: string[]) => {
    try {
      await saveReferenceAccounts(ref.entryName, accounts)
    } catch (e) {
      window.alert(`没存上：${e instanceof Error ? e.message : e}`)
      return
    }
    setMarketReferences((prev) => prev.map((r) => (r.entryName === ref.entryName ? { ...r, accounts } : r)))
    setActiveRef((prev) => (prev?.entryName === ref.entryName ? { ...prev, accounts } : prev))
  }

  const deleteReference = async (ref: MarketReference) => {
    // 别的号也在用，就只从这个号里拿掉
    const others = (ref.accounts || []).filter((id) => id !== account?.id)
    if (account && ref.accounts?.includes(account.id) && others.length) {
      const names = others.map((id) => projects.find((p) => p.id === id)?.name || id).join('、')
      if (!window.confirm(`从「${account.name}」里移除「${ref.title}」？${names}那边还留着。`)) return
      await assignReference(ref, others)
      setActiveRef(null)
      return
    }
    if (!window.confirm(`删除「${ref.title}」？文件会从电脑上删掉，不能恢复。`)) return
    await fetch(`/api/references/${encodeURIComponent(ref.entryName)}`, {
      method: 'DELETE',
    })
    setMarketReferences((prev) => prev.filter((r) => r.entryName !== ref.entryName))
    setActiveRef((prev) => (prev?.entryName === ref.entryName ? null : prev))
  }

  const renderReferenceCard = (ref: MarketReference) => (
    <div
      key={ref.entryName}
      onClick={() => setActiveRef(ref)}
      className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-xl"
    >
      {/* Visual-First Media Canvas */}
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-muted/60">
        {ref.url && ref.kind === 'image' && (
          <img
            src={ref.url}
            alt={ref.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        )}

        {ref.url && ref.kind === 'video' && (
          <video
            src={`${ref.url}#t=1.5`}
            poster={ref.posterUrl || undefined}
            muted
            loop
            playsInline
            preload="metadata"
            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
            onMouseLeave={(e) => {
              e.currentTarget.pause()
              e.currentTarget.currentTime = 1.5
            }}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        )}

        {!ref.url && (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <FileText className="h-10 w-10 opacity-40" />
          </div>
        )}

        {/* Subtle Top Badges */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
            {ref.kind === 'video' ? (
              <Video className="h-3 w-3" />
            ) : (
              <ImageIcon className="h-3 w-3" />
            )}
            {ref.category}
          </span>
          {!ref.accounts?.length && <span className="rounded-full bg-black/65 px-2.5 py-1 text-[11px] text-white">还没归账号</span>}
          <div className="flex items-center gap-1.5">
            {ref.docContent && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/90 px-2 py-0.5 text-[10px] font-medium text-primary-foreground backdrop-blur-md">
                <FileText className="h-2.5 w-2.5" />
                笔记
              </span>
            )}
            {ref.kind === 'video' && (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md">
                <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
              </span>
            )}
          </div>
        </div>

        {/* Hover overlay hint */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/60 via-black/20 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
        <div className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity duration-200 group-hover:opacity-100">
          点击看拆解 →
        </div>
      </div>

      {/* Compact Clean Footer */}
      <div className="flex flex-1 flex-col justify-between gap-2.5 p-3.5">
        <div>
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
            {ref.title}
          </h3>
          {ref.source && (
            <p className="mt-1 truncate text-[11px] text-muted-foreground">{ref.source}</p>
          )}
          {ref.stats?.likes != null && (
            <p className="mt-1 text-xs text-muted-foreground">
              {formatNumber(ref.stats.likes)} 赞{ref.stats.collects != null && ` · ${formatNumber(ref.stats.collects)} 收藏`}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(ref.tags || []).slice(0, 3).map((t) => (
            <span
              key={t}
              className="rounded-md bg-muted/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
            >
              #{t}
            </span>
          ))}
          {(ref.tags || []).length > 3 && (
            <span className="text-[10px] text-muted-foreground">+{ref.tags.length - 3}</span>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-background text-foreground md:flex">
      <AppSidebar
        accounts={projects}
        account={account}
        view={activePost ? 'create' : libraryOwner ? (topView === 'assets' ? 'ownAssets' : topView === 'voices' ? 'ownVoices' : 'ownSkills') : topView}
        activePostId={activePost?.id || null}
        counts={{ connectors: bound?.projectId === account?.id && bound ? `${bound.count}/${PLATFORMS.length}` : undefined, topics: account?.schedule.filter((i) => !i.date && i.status !== 'published').length || 0, research: account?.research.filter((r) => !r.raw).length || 0, references: accountRefs.length, assets: assets.filter((a) => !a.account).length, skills: skills.filter((s) => !s.account).length, voices: voices.filter((v) => !v.account).length, ownVoices: voices.filter((v) => account && v.account === account.id).length, ownAssets: assets.filter((a) => account && a.account === account.id).length, ownSkills: skills.filter((s) => account && s.account === account.id).length }}
        dark={dark}
        aiVoice={aiVoice}
        extensionTodo={extension.status === 'missing' || extension.status === 'old'}
        loading={loading}
        onSelectAccount={selectAccount}
        onNavigate={openView}
        onOpenPost={(postId) => account && openPost(account, postId)}
        onRefresh={loadData}
        onToggleDark={() => setDark((d) => !d)}
      />

      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8">
        {(offline || updateReady) && (
          <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-border bg-popover px-4 py-2 text-sm shadow-xl">
            {offline ? (
              'Studio 后台断开了，恢复后会自动连上'
            ) : (
              <>
                界面有新版，保存后
                <button type="button" onClick={() => location.reload()} className="ml-1 cursor-pointer text-primary underline-offset-2 hover:underline">
                  刷新
                </button>
              </>
            )}
          </div>
        )}
        {serverStale && (
          <div role="alert" className="mb-6 rounded-2xl border border-primary/50 bg-primary/10 px-5 py-4 text-sm">
            <div className="font-semibold">Studio 后台还是旧版，需要重启</div>
            <p className="mt-1 text-muted-foreground">
              文件都在，只是现在有些内容会显示不全或显示为 0。运行 <code>{COMMAND} studio restart</code>，这个页面会自动更新。
            </p>
          </div>
        )}
        {route.view !== 'extension' && (extension.status === 'missing' || extension.status === 'old') && hideTip !== extension.status && (
          <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-card px-5 py-3 text-sm">
            <span className="min-w-0 flex-1 basis-60">
              {extension.status === 'old' ? '浏览器插件有新版，更新后才能用上新功能' : '还没装浏览器插件，现在不能收藏参考、填发布页和同步数据'}
            </span>
            <Button size="sm" onClick={() => navigate('/extension')}>{extension.status === 'old' ? '去更新' : '去安装'}</Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                localStorage.setItem('studio-extension-tip', extension.status)
                setHideTip(extension.status)
              }}
            >
              不再提示
            </Button>
          </div>
        )}
        {/* MARKET REFERENCE LIBRARY (Category + Tag Organized) */}
        {route.view === 'extension' ? (
          <ExtensionPage extension={extension} hasAccount={projects.length > 0} onNext={() => navigate(buildProjectPath(account?.id || null))} />
        ) : route.view === 'calendar' ? (
          loading && projects.length === 0 ? (
            <p className="text-sm text-muted-foreground">加载中…</p>
          ) : (
            <CalendarView
              projects={projects}
              projectId={route.projectId}
              month={route.month}
              onNavigate={(pid, month) => navigate(buildCalendarPath(pid, month))}
              onOpenPost={(pid, postId) => navigate(buildProjectPath(pid, postId))}
              onOpenData={(pid, key) => {
                if (key === 'connector') return navigate(buildConnectorsPath(pid))
                setOpenItem(key)
                navigate(buildProjectPath(pid))
              }}
              onScheduleChange={setSchedule}
            />
          )
        ) : route.view === 'voices' ? (
          <VoicesPage
            key={route.owner || ''}
            owner={route.owner}
            accounts={projects.map((p) => ({ id: p.id, name: p.name }))}
            onChanged={() => void loadData()}
            onOpenPost={(account, post) => navigate(buildProjectPath(account, post, 'raw'))}
          />
        ) : route.view === 'skills' ? (
          <SkillsPage
            skills={skills}
            accounts={projects}
            owner={route.owner}
            active={route.skill}
            onOpen={(name, owner = route.owner) => navigate(buildSkillsPath(name, owner))}
            onAssign={assignSkill}
            onStarter={() => void loadData()}
          />
        ) : route.view === 'create' ? (
          account && <AccountHome
            key={account.id}
            account={account}
            onOpenPost={(postId) => openPost(account, postId)}
            onCreated={async (postId) => {
              await loadData()
              navigate(buildProjectPath(account.id, postId, 'raw'))
            }}
          />
        ) : route.view === 'topics' ? (
          account && (
            <TopicsPage
              key={account.id}
              account={account}
              topicId={route.topic}
              onOpenTopic={(id) => navigate(buildTopicsPath(account.id, id))}
              onScheduleChange={(schedule) => setSchedule(account.id, schedule)}
              onOpenPost={(postId) => openPost(account, postId)}
              onCreated={async (postId) => {
                await loadData()
                navigate(buildProjectPath(account.id, postId, 'raw'))
              }}
            />
          )
        ) : route.view === 'connectors' ? (
          account && <ConnectorsPage key={account.id} account={account} />
        ) : route.view === 'finance' ? (
          account && <FinancePage key={account.id} account={account} onOpenPost={(postId) => openPost(account, postId)} />
        ) : route.view === 'research' ? (
          account && (
            <ResearchPage
              key={account.id}
              account={account}
              file={route.file}
              onOpenReport={(file) => navigate(buildResearchPath(account.id, file))}
              onScheduleChange={(schedule) => setSchedule(account.id, schedule)}
              onOpenTopic={(id) => navigate(buildTopicsPath(account.id, id))}
              onChanged={loadData}
            />
          )
        ) : topView === 'references' ? (() => {
          const catCounts = new Map<string, number>()
          accountRefs.forEach((r) => {
            catCounts.set(r.category, (catCounts.get(r.category) || 0) + 1)
          })
          const categories = ['全部', ...Array.from(catCounts.keys())]
          const refPlatforms = REFERENCE_PLATFORMS.filter((p) => accountRefs.some((r) => r.platform === p))
          const platformNow = refPlatform && refPlatforms.includes(refPlatform) ? refPlatform : null

          const catScoped = accountRefs.filter(
            (r) => (refCategory === '全部' || r.category === refCategory) && (!platformNow || r.platform === platformNow),
          )
          const tagCounts = new Map<string, number>()
          catScoped.forEach((r) => {
            ;(r.tags || []).forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1))
          })
          const tagList = ['全部', ...Array.from(tagCounts.keys())]

          const filtered = catScoped.filter((r) => {
            const matchTag = refTag === '全部' || (r.tags || []).includes(refTag)
            const q = refQuery.trim().toLowerCase()
            const matchQuery =
              !q ||
              r.title.toLowerCase().includes(q) ||
              r.source.toLowerCase().includes(q) ||
              r.notes.toLowerCase().includes(q) ||
              Boolean(r.text?.toLowerCase().includes(q)) ||
              (r.tags || []).some((t) => t.toLowerCase().includes(q)) ||
              (r.takeaways || []).some((t) => t.toLowerCase().includes(q))
            return matchTag && matchQuery
          })

          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">参考</h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {account ? `${account.name}想学的封面、海报和视频。` : '想学的封面、海报和视频。'}在想学的帖子上打开插件侧边栏，点「抓下来」就会放进来。
                  </p>
                </div>

                {/* Category switcher */}
                <div className="inline-flex flex-wrap items-center rounded-xl border border-border bg-muted/60 p-1">
                  {categories.map((cat) => {
                    const count = cat === '全部' ? accountRefs.length : catCounts.get(cat) || 0
                    const active = refCategory === cat
                    return (
                      <button
                        key={cat}
                        onClick={() =>
                          navigate(buildReferencesPath(account?.id || null, { category: cat, tag: '全部', q: refQuery }))
                        }
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                          active
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        <span>{cat}</span>
                        <Badge variant={active ? 'default' : 'secondary'} className="text-[10px]">
                          {count}
                        </Badge>
                      </button>
                    )
                  })}
                </div>
              </div>

              {refPlatforms.length > 0 && (
                <div role="group" aria-label="按平台看" className="flex flex-wrap items-center gap-1.5">
                  {[null, ...refPlatforms].map((p) => (
                    <button
                      key={p || 'all'}
                      type="button"
                      aria-pressed={platformNow === p}
                      onClick={() => setRefPlatform(p)}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        platformNow === p ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {p && <PlatformLogo platform={p} />}
                      {p ? assetFolderLabel(p) : '全部平台'}
                      <span className="opacity-70">{p ? accountRefs.filter((r) => r.platform === p).length : accountRefs.length}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Filter Bar: Tag Pills + Search */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  {tagList.map((tag) => {
                    const count = tag === '全部' ? catScoped.length : tagCounts.get(tag) || 0
                    const active = refTag === tag
                    return (
                      <button
                        key={tag}
                        onClick={() =>
                          navigate(
                            buildReferencesPath(account?.id || null, { category: refCategory, tag, q: refQuery }),
                          )
                        }
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all',
                          active
                            ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                            : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                      >
                        <span>{tag === '全部' ? '全部标签' : `#${tag}`}</span>
                        <span className="text-[10px] opacity-75">{count}</span>
                      </button>
                    )
                  })}
                </div>

                <input
                  value={refQuery}
                  onChange={(e) =>
                    navigate(
                      buildReferencesPath(account?.id || null, {
                        category: refCategory,
                        tag: refTag,
                        q: e.target.value,
                      }),
                      { replace: true },
                    )
                  }
                  placeholder="搜索标题、标签、来源或亮点..."
                  className="h-8 w-64 rounded-lg border border-border bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
              </div>

              {/* Reference Visual Gallery */}
              {filtered.length === 0 ? (
                <Card className="p-12 text-center text-sm text-muted-foreground">
                  {accountRefs.length ? '没有符合条件的参考。' : '这个号还没有参考。看到想学的帖子，打开插件侧边栏，选这个号，点「抓下来」就行。'}
                </Card>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filtered.map((ref) => renderReferenceCard(ref))}
                </div>
              )}
            </div>
          )
        })() : topView === 'assets' ? (() => {
          const ownAssets = assets.filter((a) => (a.account || null) === assetOwner)
          const ownerName = projects.find((p) => p.id === assetOwner)?.name || assetOwner
          const catItems = ownAssets.filter((a) => assetTab === 'all' || a.category === assetTab)
          const tagCounts = new Map<string, number>()
          catItems.forEach((a) => {
            allTags(a).forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1))
          })
          const untaggedCount = catItems.filter((a) => allTags(a).length === 0).length
          // Chips: tags shared by at least two files, most common first (search finds the rest)
          const tagList = [
            '全部',
            ...(untaggedCount ? ['未打标'] : []),
            ...Array.from(tagCounts.entries())
              .filter(([t, n]) => n >= 2 || t === activeTag)
              .sort((x, y) => y[1] - x[1])
              .map(([t]) => t),
          ]
          tagCounts.set('未打标', untaggedCount)
          const q = assetQuery.trim().toLowerCase()
          const filtered = catItems.filter((a) => {
            const matchTag =
              activeTag === '全部' ||
              (activeTag === '未打标' ? allTags(a).length === 0 : allTags(a).includes(activeTag))
            const hay = [a.name, a.title, a.note, ...allTags(a), ...(a.sourceTags || []), ...(a.usedIn || [])]
              .join(' ')
              .toLowerCase()
            const matchQuery = !q || q.split(/\s+/).every((w) => hay.includes(w))
            return matchTag && matchQuery
          })

          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">{assetOwner ? `${ownerName}的素材` : '公共素材'}</h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {assetOwner ? '只给这个账号用的，比如 logo、形象、专属片头。' : '所有账号都能用的音效、音乐、图片、视频。'}
                  </p>
                </div>

                <div className="inline-flex flex-wrap items-center rounded-xl border border-border bg-muted/60 p-1">
                  {ASSET_TABS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      onClick={() => navigate(buildAssetsPath(id, { owner: assetOwner, q: assetQuery }))}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all',
                        assetTab === id
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <Icon className="h-4 w-4 text-primary" />
                      {label}
                      <Badge variant={assetTab === id ? 'default' : 'secondary'}>
                        {ownAssets.filter((a) => id === 'all' || a.category === id).length}
                      </Badge>
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter Bar: Tag Pills + Search */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  {tagList.map((tag) => {
                    const count = tag === '全部' ? catItems.length : tagCounts.get(tag) || 0
                    const active = activeTag === tag
                    return (
                      <button
                        key={tag}
                        onClick={() => navigate(buildAssetsPath(assetTab, { owner: assetOwner, tag, q: assetQuery }))}
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all',
                          active
                            ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                            : 'border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                      >
                        <span>{tag}</span>
                        <span className="text-[10px] opacity-75">{count}</span>
                      </button>
                    )
                  })}
                </div>

                <input
                  value={assetQuery}
                  onChange={(e) =>
                    navigate(
                      buildAssetsPath(assetTab, { owner: assetOwner, tag: activeTag, q: e.target.value }),
                      { replace: true },
                    )
                  }
                  placeholder="搜索名称、标签、用途、备注…"
                  className="h-8 w-56 rounded-lg border border-border bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
              </div>

              {/* Asset Grid */}
              {filtered.length === 0 ? (
                <Card className="p-12 text-center text-sm text-muted-foreground">
                  {catItems.length > 0
                    ? '没有符合筛选条件的素材。'
                    : assetOwner
                      ? `这里还没有${ownerName}自己的素材。放进 ${HOME}/media/${assetOwner}/assets/，或者在公共素材里点铅笔，把「归属」改成${ownerName}。`
                    : assetTab === 'image' || assetTab === 'video'
                      ? `还没有${assetTab === 'image' ? '图片' : '视频'}。放进 ${HOME}/${assetTab}s/，再点左下角「刷新内容」。`
                      : '这里还没有素材。'}
                  {catItems.length === 0 && !assetOwner && (assetTab === 'sfx' || assetTab === 'bgm') && <StarterButton onDone={() => void loadData()} />}
                </Card>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filtered.map((a) => (
                    <Card key={a.url} className="flex flex-col justify-between">
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <CardTitle className="text-sm leading-snug">
                              {a.title || (
                                <span className="break-all font-mono text-xs">
                                  {a.name.replace(/^fs_\d+_/, '').replace(/\.[^.]+$/, '')}
                                </span>
                              )}
                            </CardTitle>
                            <div className="mt-0.5 break-all font-mono text-[10px] text-muted-foreground">
                              {a.name}
                            </div>
                          </div>
                          <div className="flex shrink-0">
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground"
                              onClick={() => (editingKey === a.key ? setEditingKey(null) : startEdit(a))}
                              title={a.catalogued ? '编辑标签' : `不在 catalog 里：先运行 ${COMMAND} assets scan`}
                              disabled={!a.catalogued}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            {a.key.startsWith('audio/') && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-muted-foreground hover:bg-red-500/10 hover:text-red-500"
                                onClick={() => deleteAudio(a)}
                                title="从磁盘永久删除此音频"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                        {editingKey === a.key ? (
                          <div className="mt-2 space-y-1.5 text-xs">
                            {(
                              [
                                ['title', '名称'],
                                ['tags', '是什么'],
                                ['use', '用途'],
                                ['mood', '情绪'],
                                ['note', '备注'],
                              ] as const
                            ).map(([f, label]) => (
                              <label key={f} className="flex items-center gap-2">
                                <span className="w-10 shrink-0 text-muted-foreground">{label}</span>
                                <input
                                  value={editDraft[f]}
                                  onChange={(e) => setEditDraft((d) => ({ ...d, [f]: e.target.value }))}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') saveEdit(a)
                                    if (e.key === 'Escape') setEditingKey(null)
                                  }}
                                  placeholder={f === 'title' || f === 'note' ? '' : '空格分隔'}
                                  className="h-7 w-full rounded-md border bg-background px-2"
                                />
                              </label>
                            ))}
                            <label className="flex items-center gap-2">
                              <span className="w-10 shrink-0 text-muted-foreground">归属</span>
                              <OwnerSelect accounts={projects} value={editDraft.account} onChange={(account) => setEditDraft((d) => ({ ...d, account }))} className="w-full" />
                            </label>
                            {a.sourceTags.length > 0 && (
                              <div className="text-[10px] text-muted-foreground">
                                来源标签：{a.sourceTags.slice(0, 14).join(' · ')}
                              </div>
                            )}
                            <div className="flex justify-end gap-2 pt-1">
                              <Button size="sm" variant="ghost" onClick={() => setEditingKey(null)}>
                                取消
                              </Button>
                              <Button size="sm" onClick={() => saveEdit(a)}>
                                <Check className="h-3.5 w-3.5" />
                                保存
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {allTags(a).length === 0 && (
                                <Badge variant="outline" className="border-dashed text-[10px] text-muted-foreground">
                                  未打标
                                </Badge>
                              )}
                              {a.tags.map((t) => (
                                <Badge key={'t' + t} variant="secondary" className="text-[10px]">
                                  {t}
                                </Badge>
                              ))}
                              {a.use.map((t) => (
                                <Badge key={'u' + t} variant="outline" className="text-[10px]">
                                  {t}
                                </Badge>
                              ))}
                              {a.mood.map((t) => (
                                <Badge key={'m' + t} variant="outline" className="text-[10px] italic">
                                  {t}
                                </Badge>
                              ))}
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                              {a.duration != null && <span>{a.duration}s</span>}
                              {a.width != null && <span>{a.width}×{a.height}</span>}
                              <span>{formatBytes(a.size)}</span>
                              {a.license &&
                                (a.sourceUrl ? (
                                  <a href={a.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                                    {a.license}
                                  </a>
                                ) : (
                                  <span>{a.license}</span>
                                ))}
                              {a.usedIn.length > 0 && <span>用于 {a.usedIn.join('、')}</span>}
                            </div>
                            {a.note && <div className="mt-1 text-[11px] text-muted-foreground">{a.note}</div>}
                          </>
                        )}
                      </CardHeader>
                      <CardContent className="pt-2">
                        {a.category === 'image' ? (
                          <img
                            src={a.url}
                            alt={a.title || a.name}
                            loading="lazy"
                            onClick={() => setLightbox(a.url)}
                            className="h-48 w-full cursor-zoom-in rounded-lg bg-muted/40 object-contain"
                          />
                        ) : a.category === 'video' ? (
                          <video
                            controls
                            playsInline
                            preload="metadata"
                            src={a.url}
                            onPlay={(e) => {
                              document.querySelectorAll<HTMLMediaElement>('audio, video').forEach((el) => {
                                if (el !== e.currentTarget) el.pause()
                              })
                            }}
                            className="h-48 w-full rounded-lg bg-black object-contain"
                          />
                        ) : (
                          <audio
                            controls
                            preload="none"
                            src={a.url}
                            onPlay={(e) => {
                              document.querySelectorAll<HTMLMediaElement>('audio, video').forEach((el) => {
                                if (el !== e.currentTarget) el.pause()
                              })
                            }}
                            className="h-9 w-full"
                          />
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )
        })() : !activeProject ? (
          <div className="space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">全部账号</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {projects.length || loading ? '选一个账号，看它的作品和排期。' : '先建一个账号。一个账号就是一个身份，它的小红书、抖音、B 站等建好后再绑定。'}
                </p>
              </div>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {projects.map((proj) => (
                <Card
                  key={proj.id}
                  onClick={() => navigate(buildProjectPath(proj.id))}
                  className="group cursor-pointer overflow-hidden transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
                >
                  <div className="relative h-44 w-full overflow-hidden border-b border-border bg-muted/40">
                    {proj.previewCover ? (
                      <img
                        src={proj.previewCover}
                        alt={proj.name}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground/40">
                        <FolderKanban className="h-12 w-12" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                    <div className="absolute bottom-3.5 left-4 right-4 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        {proj.iconUrl ? (
                          <img
                            src={proj.iconUrl}
                            alt={proj.name}
                            className="h-9 w-9 rounded-xl border border-white/20 object-cover shadow"
                          />
                        ) : (
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-black/50 text-sm font-bold text-white">
                            {proj.name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="text-base font-semibold text-white">{proj.name}</div>
                          <div className="font-mono text-[11px] text-white/75">{proj.id}</div>
                        </div>
                      </div>
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition group-hover:bg-primary group-hover:text-primary-foreground">
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </div>
                  </div>

                  <CardContent className="pt-4">
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg bg-muted/50 px-2 py-2">
                        <div className="text-lg font-semibold tabular-nums">{proj.counts.posts}</div>
                        <div className="text-[11px] text-muted-foreground">作品</div>
                      </div>
                      <div className="rounded-lg bg-muted/50 px-2 py-2">
                        <div className="text-lg font-semibold tabular-nums">{proj.counts.videos}</div>
                        <div className="text-[11px] text-muted-foreground">成片</div>
                      </div>
                      <div className="rounded-lg bg-muted/50 px-2 py-2">
                        <div className="text-lg font-semibold tabular-nums">{proj.counts.covers}</div>
                        <div className="text-[11px] text-muted-foreground">封面</div>
                      </div>
                    </div>
                  </CardContent>

                  <CardFooter className="text-xs text-muted-foreground">
                    <span>进入账号</span>
                  </CardFooter>
                </Card>
              ))}
            </div>
            {!loading && (
              <NewAccount
                onCreated={async (id) => {
                  await loadData()
                  navigate(buildConnectorsPath(id))
                }}
              />
            )}
          </div>
        ) : (
          <div className="space-y-6">
              {!activePost ? (
                <Dashboard
                  key={activeProject.id}
                  account={activeProject}
                  projects={[...new Map([...projects.map((p) => [p.id, p.name] as const), ...projects.map((p) => [p.project.id, p.project.name] as const)])].map(([id, name]) => ({ id, name }))}
                  onAccountSaved={loadData}
                  openItem={openItem}
                  onOpenConnectors={() => navigate(buildConnectorsPath(activeProject.id))}
                  onItemOpened={clearOpenItem}
                  onOpenPost={(postId) => openPost(activeProject, postId)} />
              ) : (
                <>
                  <div className="space-y-3">
                    <div className="min-w-0 px-1">
                      <div className="flex items-center gap-2.5">
                        <Badge>{activePost.id}</Badge>
                        <h1 className="min-w-0 truncate text-xl font-bold tracking-tight">{titleWithoutId(activePost) || activePost.id}</h1>
                      </div>
                      {activePost.summary && (
                        <p className="mt-1 text-xs text-muted-foreground">{activePost.summary}</p>
                      )}
                    </div>

                    {/* 每个页签就是一个同名文件夹：创作专区（raw）+ 各平台 */}
                    <nav className="flex flex-wrap items-center gap-0.5 rounded-lg border border-border bg-muted/60 p-1">
                      {(['raw', ...PLATFORMS] as PostTab[]).map((key) => {
                        const cfg = key === 'raw' ? undefined : activePost.publishConfig?.[key]
                        const filled =
                          key === 'raw'
                            ? hasWork(activePost)
                            : platformHasContent(activePost, key)
                        return (
                          <button
                            key={key}
                            type="button"
                            aria-current={postTab === key ? 'page' : undefined}
                            title={filled ? undefined : '还没有内容'}
                            onClick={() => navigate(buildProjectPath(activeProject.id, activePost.id, key))}
                            className={cn(
                              'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-all',
                              postTab === key
                                ? 'bg-background text-foreground shadow-sm'
                                : filled
                                  ? 'text-foreground/75 hover:text-foreground'
                                  : 'text-muted-foreground/50 hover:text-foreground',
                            )}
                          >
                            {key === 'raw' ? (
                              <img src="/icon.svg" alt="" className={cn('h-4 w-4 shrink-0', !filled && 'opacity-40 grayscale')} />
                            ) : (
                              <PlatformLogo platform={key} className={cn(!filled && 'opacity-40 grayscale')} />
                            )}
                            {key === 'raw' ? '创作专区' : assetFolderLabel(key)}
                            {cfg?.scheduleEnabled && cfg.scheduleTime && (
                              <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary">
                                {cfg.scheduleTime.slice(5)}
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </nav>
                  </div>

                  {postTab === 'raw' ? (
                    <WorkPanel
                      key={`${activeProject.id}/${activePost.id}`}
                      projectId={activeProject.id}
                      postId={activePost.id}
                      dir={route.view === 'projects' ? route.dir : ''}
                      part={route.view === 'projects' ? route.part : 'cover'}
                      onOpenPart={(part) => navigate(buildProjectPath(activeProject.id, activePost.id, 'raw', '', part))}
                      onOpenDir={(dir) => navigate(buildProjectPath(activeProject.id, activePost.id, 'raw', dir, 'files'))}
                      draft={activePost.draft}
                      config={activePost.publishConfig}
                      onOpenImage={setLightbox}
                      account={activeProject}
                      onConfig={(nextCfg) => handlePublishConfigSaved(activeProject.id, activePost.id, nextCfg)}
                    />
                  ) : null}
                  {/* 切到创作专区时只是藏起来，没保存的修改还在 */}
                  <div className={postTab === 'raw' ? 'hidden' : undefined}>
                    <PublishConfigPanel
                      key={`${activeProject.id}/${activePost.id}`}
                      platform={postTab === 'raw' ? 'xhs' : postTab}
                      projectId={activeProject.id}
                      postId={activePost.id}
                      account={activeProject}
                      postTitle={activePost.title}
                      videos={activePost.videos}
                      covers={activePost.covers}
                      rawFiles={activePost.rawFiles}
                      initialConfig={activePost.publishConfig}
                      onSaved={(nextCfg) => handlePublishConfigSaved(activeProject.id, activePost.id, nextCfg)}
                      onOpenPublishDialog={(plat) => {
                        setPublishPlatform(plat)
                        setXhsDialogOpen(true)
                      }}
                    />
                  </div>
                </>
              )}
          </div>
        )}
        </div>
      </main>

      {activeRef && (
        <div
          onClick={() => setActiveRef(null)}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="grid max-h-[90vh] w-full max-w-6xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl lg:grid-cols-12"
          >
            {/* Left Media Stage */}
            <div className="relative flex min-h-[320px] items-center justify-center bg-black/90 p-4 lg:col-span-7 lg:min-h-[600px]">
              {activeRef.url && activeRef.kind === 'image' && (
                <>
                  <img
                    src={activeRef.url}
                    alt={activeRef.title}
                    onClick={() => setLightbox(activeRef.url)}
                    className="max-h-[78vh] w-auto cursor-zoom-in rounded-xl object-contain"
                  />
                  <button
                    onClick={() => setLightbox(activeRef.url)}
                    className="absolute bottom-4 right-4 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md hover:bg-white/25"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    全屏放大
                  </button>
                </>
              )}

              {activeRef.url && activeRef.kind === 'video' && (
                <video
                  key={activeRef.url}
                  src={activeRef.url}
                  poster={activeRef.posterUrl || undefined}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[78vh] w-auto rounded-xl"
                />
              )}
            </div>

            {/* Right Inspector Panel */}
            <div className="flex max-h-[90vh] flex-col border-t border-border bg-card lg:col-span-5 lg:border-l lg:border-t-0">
              <div className="flex items-start justify-between gap-3 border-b border-border p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge>{activeRef.category}</Badge>
                    {activeRef.source && (
                      <Badge variant="outline" className="text-[11px]">
                        {activeRef.source}
                      </Badge>
                    )}
                    {activeRef.createdAt && (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {activeRef.createdAt}
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2.5 text-base font-bold leading-snug text-foreground">
                    {activeRef.title}
                  </h2>
                </div>
                <button
                  onClick={() => setActiveRef(null)}
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                <fieldset>
                  <legend className="text-xs font-semibold">哪些号用得上</legend>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {projects.map((p) => {
                      const on = Boolean(activeRef.accounts?.includes(p.id))
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={on}
                          onClick={() => assignReference(activeRef, on ? activeRef.accounts!.filter((x) => x !== p.id) : [...(activeRef.accounts || []), p.id])}
                          className={cn(
                            'cursor-pointer rounded-lg border px-2.5 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            on ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {p.name}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
                {activeRef.pageUrl && (
                  <a
                    href={activeRef.pageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    看原网页
                  </a>
                )}

                {activeRef.stats && Object.keys(activeRef.stats).length > 0 && (
                  <div>
                    <dl className="flex flex-wrap gap-x-6 gap-y-3">
                      {REF_STATS.filter(([k]) => activeRef.stats![k] != null).map(([k, label]) => (
                        <div key={k} className="flex flex-col-reverse">
                          <dt className="text-xs text-muted-foreground">{label}</dt>
                          <dd className="text-lg font-semibold tabular-nums">{formatNumber(activeRef.stats![k])}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {[activeRef.publishedAt && `发布于 ${activeRef.publishedAt}`, activeRef.capturedAt && `${formatTime(activeRef.capturedAt)} 抓的`].filter(Boolean).join('，')}
                    </p>
                  </div>
                )}

                {activeRef.text && (
                  <div>
                    <div className="mb-1.5 text-xs font-semibold text-foreground">原文</div>
                    <p className="whitespace-pre-line break-words text-xs leading-relaxed text-muted-foreground">{activeRef.text}</p>
                  </div>
                )}

                {activeRef.takeaways.length > 0 && (
                  <div className="rounded-xl border border-border/80 bg-muted/30 p-4">
                    <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                      可复用亮点拆解
                    </div>
                    <ul className="space-y-2">
                      {activeRef.takeaways.map((item) => (
                        <li
                          key={item}
                          className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"
                        >
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-(--primary-ink)" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {activeRef.notes && (
                  <div>
                    <div className="mb-1.5 text-xs font-semibold text-foreground">备注说明</div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {activeRef.notes}
                    </p>
                  </div>
                )}

                {(activeRef.tags || []).length > 0 && (
                  <div>
                    <div className="mb-2 text-xs font-semibold text-foreground">标签（点击筛选）</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(activeRef.tags || []).map((t) => (
                        <button
                          key={t}
                          onClick={() => {
                            setActiveRef(null)
                            navigate(buildReferencesPath(account?.id || null, { category: refCategory, tag: t, q: refQuery }))
                          }}
                          className="cursor-pointer rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary hover:text-primary"
                        >
                          #{t}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeRef.extras && activeRef.extras.length > 0 && (
                  <div>
                    <div className="mb-2 text-xs font-semibold text-foreground">随附资产</div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeRef.extras.map((item) => (
                        <Badge key={item} variant="secondary" className="font-mono text-[10px]">
                          {item}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {activeRef.docContent && (
                  <div className="rounded-xl border border-border/80 bg-muted/20 p-4">
                    <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <FileText className="h-3.5 w-3.5 text-primary" />
                      教学笔记（{activeRef.docName || 'notes.md'}）
                    </div>
                    <Markdown
                      source={activeRef.docContent}
                      breaks
                      className="max-h-96 overflow-auto rounded-lg bg-background/80 p-4 text-[13px]"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3.5 text-xs text-muted-foreground">
                <span className="truncate font-mono text-[11px]">
                  {activeRef.entryName} · {formatBytes(activeRef.size)}
                </span>
                <div className="flex items-center gap-2">
                  {activeRef.url && activeRef.file && (
                    <a href={activeRef.url} download={activeRef.file}>
                      <Button size="sm" variant="outline">
                        <Download className="h-3.5 w-3.5" />
                        下载源文件
                      </Button>
                    </a>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:bg-red-500/10 hover:text-red-500"
                    onClick={() => deleteReference(activeRef)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    移除
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeProject && activePost && (
        <XhsPublishDialog
          open={xhsDialogOpen}
          onClose={() => setXhsDialogOpen(false)}
          projectId={activeProject.id}
          projectName={activeProject.name}
          post={activePost}
          initialPlatform={publishPlatform}
          onConfigSaved={(nextCfg) => handlePublishConfigSaved(activeProject.id, activePost.id, nextCfg)}
        />
      )}

      {lightbox && (
        <div
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 backdrop-blur-sm"
        >
          <button
            onClick={() => setLightbox(null)}
            className="absolute right-6 top-6 inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightbox}
            alt="Preview"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[90vw] rounded-2xl shadow-2xl"
          />
        </div>
      )}
    </div>
  )
}
