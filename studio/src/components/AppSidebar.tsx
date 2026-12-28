import { useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  Bookmark,
  ChartNoAxesColumn,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronsUpDown,
  FileSearch,
  FolderKanban,
  Layers,
  Lightbulb,
  LayoutGrid,
  Menu,
  MessageCircle,
  Moon,
  PanelLeft,
  PenLine,
  Plug,
  Puzzle,
  RefreshCw,
  Settings,
  Star,
  Sun,
  Wallet,
  WandSparkles,
  X,
} from 'lucide-react'
import { SettingsDialog } from '@/components/SettingsDialog'
import { ContactDialog } from '@/components/ContactDialog'
import { Button } from '@/components/ui/button'
import { REPO_URL } from '@/lib/project'
import { springLayout } from '@/lib/spring'
import { cn } from '@/lib/utils'

const FOCUS = 'cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const SUPPORT = `flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border text-xs font-medium hover:border-primary/50 hover:bg-accent/60 ${FOCUS}`
const SUPPORT_ICON = `flex h-9 w-9 items-center justify-center rounded-lg hover:bg-accent ${FOCUS}`

export interface SidebarAccount {
  id: string
  name: string
  iconUrl: string | null
  previewCover: string | null
  project: { id: string; name: string }
  posts: { id: string; title: string }[]
}

// 有的标题自己就以编号开头，旁边已经有编号了
export function titleWithoutId(post: { id: string; title: string }) {
  return post.title.startsWith(post.id) ? post.title.slice(post.id.length).replace(/^[\s:：·\-—]+/, '') : post.title
}

export function AccountAvatar({ account, className }: { account: SidebarAccount; className?: string }) {
  const src = account.iconUrl || account.previewCover
  return src ? (
    <img src={src} alt="" className={cn('h-8 w-8 shrink-0 rounded-lg border border-border object-cover', className)} />
  ) : (
    <span
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-sm font-semibold text-primary',
        className,
      )}
    >
      {account.name.slice(0, 1).toUpperCase()}
    </span>
  )
}

function AccountSwitcher({
  accounts,
  account,
  collapsed,
  onSelect,
}: {
  accounts: SidebarAccount[]
  account: SidebarAccount | null
  collapsed: boolean
  onSelect: (id: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pick = (id: string | null) => {
    setOpen(false)
    onSelect(id)
  }
  const all = (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-card">
      <LayoutGrid className="h-4 w-4 text-muted-foreground" />
    </span>
  )
  const optionClass =
    'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none'

  return (
    <div ref={box} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`切换账号，当前：${account?.name || '全部账号'}`}
        title={collapsed ? account?.name || '全部账号' : undefined}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex w-full cursor-pointer items-center gap-2.5 rounded-xl p-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          !collapsed && 'border border-border bg-background/60',
          collapsed && 'px-2 py-1',
        )}
      >
        {account ? <AccountAvatar account={account} /> : all}
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11px] text-muted-foreground">账号</span>
              <span className="block truncate text-sm font-semibold leading-tight">{account?.name || '全部账号'}</span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </>
        )}
      </button>

      {open && (
        <div
          className={cn(
            'absolute z-50 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl',
            'max-h-[70vh] overflow-y-auto',
            collapsed ? 'left-full top-0 ml-2 w-56' : 'inset-x-0 top-full mt-1.5',
          )}
        >
          <button type="button" onClick={() => pick(null)} className={optionClass}>
            {all}
            <span className="flex-1">全部账号</span>
            {!account && <Check className="h-4 w-4 text-primary" />}
          </button>
          <div className="my-1 border-t border-border" />
          {[...new Map(accounts.map((a) => [a.project.id, a.project.name]))].map(([projectId, projectName]) => (
            <div key={projectId}>
              {/* 一个项目有几个号时才需要分组名 */}
              {accounts.filter((a) => a.project.id === projectId).length > 1 && (
                <div className="truncate px-2 pb-0.5 pt-1.5 text-[11px] text-muted-foreground">{projectName}</div>
              )}
          {accounts.filter((a) => a.project.id === projectId).map((a) => (
            <button key={a.id} type="button" onClick={() => pick(a.id)} className={optionClass}>
              <AccountAvatar account={a} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{a.name}</span>
                <span className="block text-[11px] text-muted-foreground">{a.posts.length} 条作品</span>
              </span>
              {account?.id === a.id && <Check className="h-4 w-4 shrink-0 text-primary" />}
            </button>
          ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const LIST_LIMIT = 5

export type SidebarView = 'projects' | 'topics' | 'research' | 'finance' | 'connectors' | 'extension' | 'create' | 'skills' | 'calendar' | 'references' | 'assets' | 'voices' | 'ownAssets' | 'ownSkills' | 'ownVoices'

interface AppSidebarProps {
  accounts: SidebarAccount[]
  account: SidebarAccount | null
  view: SidebarView
  activePostId: string | null
  counts: { connectors?: string; topics: number; research: number; references: number; assets: number; skills: number; voices: number; ownAssets: number; ownSkills: number; ownVoices: number }
  dark: boolean
  extensionTodo: boolean // 插件没装或者要更新
  loading: boolean
  onSelectAccount: (id: string | null) => void
  onNavigate: (view: SidebarView) => void
  onOpenPost: (postId: string) => void
  aiVoice: boolean // 关掉 AI 配音，就不用管音色
  onRefresh: () => void
  onToggleDark: () => void
}

export function AppSidebar(props: AppSidebarProps) {
  const [pinned, setPinned] = useState(() => localStorage.getItem('studio-sidebar') === 'collapsed')
  const [scrolled, setScrolled] = useState(false) // 往下滚时自动收起
  const keepOpen = useRef(false) // 滚动中手动展开了，回到顶部前不再自动收
  const away = useRef(false) // 离开过顶部；在顶部手动收起时不会马上又弹开
  const collapsed = pinned || scrolled
  const [mobileOpen, setMobileOpen] = useState(false)
  const [contact, setContact] = useState(false)
  const [settings, setSettings] = useState(false)

  useEffect(() => {
    localStorage.setItem('studio-sidebar', pinned ? 'collapsed' : 'open')
  }, [pinned])
  useEffect(() => {
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      const down = y > last
      last = y
      if (y > 120) away.current = true
      if (y < 8) {
        keepOpen.current = false
        const back = away.current
        away.current = false
        // 回到顶部就展开，不管是自动收的还是手动收的
        if (scrolled || (pinned && back))
          springLayout(() => {
            setScrolled(false)
            setPinned(false)
          })
      } else if (
        !pinned && !scrolled && down && y > 120 && !keepOpen.current && window.innerWidth >= 768 &&
        document.documentElement.scrollHeight - window.innerHeight > 400 && // 太短的页面收了也没意义，还会来回跳
        !document.querySelector('[data-sidebar] [aria-haspopup][aria-expanded="true"]')
      )
        springLayout(() => setScrolled(true))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [pinned, scrolled])

  const toggle = () =>
    springLayout(() => {
      if (scrolled && !pinned) {
        keepOpen.current = true
        setScrolled(false)
      } else {
        setScrolled(false)
        setPinned(!pinned)
      }
    })
  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMobileOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [mobileOpen])

  return (
    <>
      {contact && <ContactDialog onClose={() => setContact(false)} />}
      {settings && <SettingsDialog onChanged={props.onRefresh} onClose={() => setSettings(false)} />}
      {/* 窄屏：一条细栏加抽屉 */}
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background px-3 py-2 md:hidden">
        <Button variant="ghost" size="icon" aria-label="打开导航" onClick={() => setMobileOpen(true)}>
          <Menu className="h-4 w-4" />
        </Button>
        <span className="truncate text-sm font-semibold">{props.account?.name || 'Ooomni'}</span>
      </div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="导航">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative flex h-full w-64 flex-col border-r border-border bg-card">
            <SidebarBody
              {...props}
              collapsed={false}
              onClose={() => setMobileOpen(false)}
              onContact={() => {
                setMobileOpen(false)
                setContact(true)
              }}
              onSettings={() => {
                setMobileOpen(false)
                setSettings(true)
              }}
            />
          </aside>
        </div>
      )}
      {/* 占位的宽度立刻变，看得见的面板用弹簧跟上 */}
      <div className={cn('hidden shrink-0 md:block', collapsed ? 'w-16' : 'w-64')} />
      <aside
        data-sidebar
        className={cn('fixed inset-y-0 left-0 z-30 hidden flex-col whitespace-nowrap border-r border-border bg-card md:flex', collapsed ? 'w-16' : 'w-64')}
      >
        <SidebarBody {...props} collapsed={collapsed} onToggleCollapse={toggle} onContact={() => setContact(true)} onSettings={() => setSettings(true)} />
      </aside>
    </>
  )
}

function SidebarBody({
  accounts,
  account,
  view,
  activePostId,
  counts,
  dark,
  extensionTodo,
  loading,
  onSelectAccount,
  onNavigate,
  onOpenPost,
  aiVoice,
  onRefresh,
  onToggleDark,
  collapsed,
  onContact,
  onSettings,
  onToggleCollapse,
  onClose,
}: AppSidebarProps & { collapsed: boolean; onContact: () => void; onSettings: () => void; onToggleCollapse?: () => void; onClose?: () => void }) {
  const done = (fn: () => void) => () => {
    fn()
    onClose?.()
  }

  const [listOpen, setListOpenState] = useState(() => localStorage.getItem('studio-post-list') !== 'closed')
  const [showAll, setShowAll] = useState(false)
  const setListOpen = (open: boolean) => {
    localStorage.setItem('studio-post-list', open ? 'open' : 'closed')
    setListOpenState(open)
  }
  // 只列最近几条；正在看的那条总在
  const shownPosts = (account?.posts || []).filter((p, i) => showAll || i < LIST_LIMIT || p.id === activePostId)

  const item = (id: SidebarView, label: string, Icon: typeof Layers, count?: number | string, fullLabel = label) => {
    const active = view === id
    // 下面列着的作品已经有底色了，这一行就不再加，免得两块叠在一起
    const childActive = active && id === 'create' && !collapsed && listOpen && Boolean(activePostId)
    return (
      <button
        type="button"
        aria-current={active && !childActive ? 'page' : undefined}
        aria-label={collapsed ? fullLabel : undefined}
        title={collapsed ? fullLabel : undefined}
        onClick={done(() => onNavigate(id))}
        className={cn(
          'flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          collapsed && 'px-4',
          active ? cn('font-medium text-foreground', childActive ? 'hover:bg-accent/60' : 'bg-accent') : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
        )}
      >
        <Icon className={cn('h-4 w-4 shrink-0', active && 'text-primary')} />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate text-left">{label}</span>
            {count !== undefined && <span className={cn('text-xs tabular-nums text-muted-foreground', id === 'create' && Number(count) > 0 && 'mr-6')}>{count}</span>}
          </>
        )}
      </button>
    )
  }
  const group = (label: string) =>
    collapsed ? (
      <div className="mx-2 my-2 border-t border-border" />
    ) : (
      <div className="truncate px-2.5 pb-1 pt-4 text-[11px] font-medium text-muted-foreground">{label}</div>
    )

  return (
    <>
      <div className={cn('flex h-14 shrink-0 items-center gap-2 px-3', collapsed && 'px-4')}>
        {!collapsed && (
          <span className="flex min-w-0 flex-1 items-center gap-2 pl-1 text-sm font-semibold tracking-tight">
            <img src="/icon.svg" alt="" className="h-6 w-6 shrink-0" />
            <span className="truncate">Ooomni</span>
          </span>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground"
          aria-label={onClose ? '关闭导航' : collapsed ? '展开侧边栏' : '收起侧边栏'}
          title={onClose ? '关闭导航' : collapsed ? '展开侧边栏' : '收起侧边栏'}
          onClick={onClose || onToggleCollapse}
        >
          {onClose ? <X className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
        </Button>
      </div>

      <div className={cn('shrink-0 px-3', collapsed && 'px-2')}>
        <AccountSwitcher
          accounts={accounts}
          account={account}
          collapsed={collapsed}
          onSelect={(id) => done(() => onSelectAccount(id))()}
        />
      </div>

      <nav aria-label="主导航" className={cn('min-h-0 flex-1 overflow-y-auto px-3 pb-3', collapsed && 'px-2')}>
        {group(account ? '运营' : '内容')}
        {account ? item('projects', '数据', ChartNoAxesColumn) : item('projects', '全部账号', FolderKanban, accounts.length)}
        {item('calendar', '日历', CalendarClock)}
        {account && item('research', '调研', FileSearch, counts.research)}
        {account && item('topics', '灵感与选题', Lightbulb, counts.topics)}
        {account && (
          <div className="relative">
            {item('create', '创作与发布', PenLine, account.posts.length)}
            {!collapsed && account.posts.length > 0 && (
              <button
                type="button"
                aria-expanded={listOpen}
                aria-label={listOpen ? '收起作品列表' : '展开作品列表'}
                title={listOpen ? '收起作品列表' : '展开作品列表'}
                onClick={() => setListOpen(!listOpen)}
                className="absolute right-1 top-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-background/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-300', !listOpen && '-rotate-90')} />
              </button>
            )}
          </div>
        )}
        {!collapsed && account && account.posts.length > 0 && (
          <div
            inert={!listOpen}
            className={cn('grid transition-[grid-template-rows,opacity] duration-300 motion-reduce:transition-none', listOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr] opacity-0')}
          >
          <div className="min-h-0 overflow-hidden">
          <ul className="my-1.5 ml-[1.1rem] space-y-1 border-l border-border pl-2.5 pr-0.5">
            {shownPosts.map((p) => {
              const active = activePostId === p.id
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    title={p.title}
                    onClick={done(() => onOpenPost(p.id))}
                    className={cn(
                      'flex w-full cursor-pointer items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'bg-primary/15 text-foreground'
                        : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                    )}
                  >
                    <span className={cn('shrink-0 font-mono text-[11px]', active && 'text-primary')}>{p.id}</span>
                    <span className="truncate">{titleWithoutId(p)}</span>
                  </button>
                </li>
              )
            })}
            {account.posts.length > LIST_LIMIT && (
              <li>
                <button
                  type="button"
                  onClick={() => setShowAll(!showAll)}
                  className="w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-accent/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showAll ? '只看最近几条' : `还有 ${account.posts.length - shownPosts.length} 条`}
                </button>
              </li>
            )}
          </ul>
          </div>
          </div>
        )}
        {account && item('finance', '财务', Wallet)}
        {account && item('connectors', '连接器', Plug, counts.connectors)}

        {account && (
          <>
            {group(`${account.name}的资料`)}
            {item('references', '参考', Bookmark, counts.references)}
            {item('ownAssets', '素材', Layers, counts.ownAssets, `${account.name}的素材`)}
            {aiVoice && item('ownVoices', '音色', AudioLines, counts.ownVoices, `${account.name}的音色`)}
            {item('ownSkills', 'Skills', WandSparkles, counts.ownSkills, `${account.name}的 Skills`)}
          </>
        )}

        {group('公共资料')}
        {item('assets', '素材', Layers, counts.assets, '公共素材')}
        {aiVoice && item('voices', '音色', AudioLines, counts.voices, '公共音色')}
        {item('skills', 'Skills', WandSparkles, counts.skills, '公共 Skills')}
        {item('extension', '浏览器插件', Puzzle, extensionTodo ? '去看看' : undefined)}
      </nav>

      <div className={cn('flex shrink-0 border-t border-border', collapsed ? 'flex-col gap-1 px-3.5 pt-2' : 'gap-2 px-3 pt-3')}>
        <a href={REPO_URL} target="_blank" rel="noreferrer" aria-label="去 GitHub 点个 Star" title="去 GitHub 点个 Star" className={collapsed ? SUPPORT_ICON : SUPPORT}>
          <Star className="h-4 w-4 shrink-0 text-primary" />
          {!collapsed && '点个 Star'}
        </a>
        <button type="button" onClick={onContact} aria-label="联系作者和反馈" title="联系作者和反馈" className={collapsed ? SUPPORT_ICON : SUPPORT}>
          <MessageCircle className="h-4 w-4 shrink-0 text-primary" />
          {!collapsed && '联系作者'}
        </button>
      </div>
      <div className={cn('flex shrink-0 gap-1', collapsed ? 'flex-col px-3.5 py-1' : 'p-3 pt-2')}>
        <Button
          variant="ghost"
          size={collapsed ? 'icon' : 'sm'}
          className={cn('text-muted-foreground', !collapsed && 'min-w-0 flex-1 justify-start px-2.5')}
          onClick={onRefresh}
          aria-label="刷新内容"
          title="重新读取文件夹里的内容"
        >
          <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          {!collapsed && <span className="truncate">刷新内容</span>}
        </Button>
        <Button variant="ghost" size="icon" className={cn('text-muted-foreground', !collapsed && 'h-8 w-8')} onClick={onSettings} aria-label="设置" title="设置">
          <Settings className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className={cn('text-muted-foreground', !collapsed && 'h-8 w-8')}
          onClick={onToggleDark}
          aria-label={dark ? '切换浅色模式' : '切换深色模式'}
          title={dark ? '切换浅色模式' : '切换深色模式'}
        >
          {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
      </div>
    </>
  )
}
