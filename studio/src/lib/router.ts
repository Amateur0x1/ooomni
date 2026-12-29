import { useCallback, useEffect, useState } from 'react'
import { toDateKey } from '@/lib/schedule'
import { PLATFORMS } from '@/lib/platformAssets'
import type { PublishPlatform } from '@/lib/xhsExtensionBridge'

// 作品页的页签就是平台（对应同名文件夹），外加创作专区（raw）
export type PostTab = PublishPlatform | 'raw'
// 创作专区里的二级页签，按做的顺序排
export const WORK_TABS = ['cover', 'voice', 'draft', 'assets', 'files'] as const
export type WorkTab = (typeof WORK_TABS)[number]
export type AssetTab = 'all' | 'sfx' | 'bgm' | 'image' | 'video'

export type StudioRoute =
  | {
      view: 'projects'
      projectId: string | null
      postId: string | null
      postTab: PostTab | null
      dir: string // 创作专区里打开的文件夹
      part: WorkTab
    }
  | { view: 'create'; projectId: string } // 创作与发布：这个账号的作品列表
  | { view: 'skills'; skill: string | null; owner: string | null } // owner：哪个账号自己的，null 是公共的
  | { view: 'voices'; owner: string | null } // 音色：owner 同上
  | { view: 'topics'; projectId: string; topic: string | null } // topic 是正在写的那条
  | { view: 'finance'; projectId: string }
  | { view: 'connectors'; projectId: string }
  | { view: 'extension' } // 浏览器插件：安装和更新
  | { view: 'research'; projectId: string; file: string | null } // file 是打开的报告
  | {
      view: 'references'
      projectId: string | null
      category: string
      tag: string
      q: string
    }
  | {
      view: 'assets'
      assetTab: AssetTab
      owner: string | null
      tag: string
      q: string
    }
  | {
      view: 'calendar'
      projectId: string | null
      month: string // YYYY-MM
    }

const VALID_POST_TABS = new Set<PostTab>([...PLATFORMS, 'raw'])

const ASSET_TABS: AssetTab[] = ['all', 'sfx', 'bgm', 'image', 'video']

export function parseRoute(pathname: string, search: string): StudioRoute {
  const cleanPath = pathname.replace(/\/+$/, '') || '/'
  const segments = cleanPath === '/' ? [] : cleanPath.slice(1).split('/').map((s) => decodeURIComponent(s))
  const params = new URLSearchParams(search)

  if (segments[0] === 'create' && segments[1]) return { view: 'create', projectId: segments[1] }
  // 旧地址 /topics/<账号>?file= 打开的是报告
  if ((segments[0] === 'research' || (segments[0] === 'topics' && params.get('file'))) && segments[1]) return { view: 'research', projectId: segments[1], file: params.get('file') }
  if (segments[0] === 'topics' && segments[1]) return { view: 'topics', projectId: segments[1], topic: segments[2] || null }
  if (segments[0] === 'connectors' && segments[1]) return { view: 'connectors', projectId: segments[1] }
  if (segments[0] === 'finance' && segments[1]) return { view: 'finance', projectId: segments[1] }
  if (segments[0] === 'extension') return { view: 'extension' }
  if (segments[0] === 'voices') return { view: 'voices', owner: params.get('account') || null }
  if (segments[0] === 'skills') return { view: 'skills', skill: segments[1] || null, owner: params.get('account') || null }

  if (segments[0] === 'references') {
    return {
      view: 'references',
      projectId: segments[1] || null,
      category: params.get('cat') || '全部',
      tag: params.get('tag') || '全部',
      q: params.get('q') || '',
    }
  }

  // /audio/... 是「音频中心」时期的旧地址
  if (segments[0] === 'assets' || segments[0] === 'audio') {
    const assetTab = ASSET_TABS.find((t) => t === segments[1]) || 'all'
    return {
      view: 'assets',
      assetTab,
      owner: params.get('account') || null,
      tag: params.get('tag') || '全部',
      q: params.get('q') || '',
    }
  }

  if (segments[0] === 'calendar') {
    const month = params.get('month') || ''
    return {
      view: 'calendar',
      projectId: segments[1] || null,
      month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : toDateKey(new Date()).slice(0, 7),
    }
  }

  if (segments[0] === 'projects' && segments[1]) {
    const projectId = segments[1]
    const postId = segments[2] || null
    // 旧链接 /copy 现在在 raw 里；/videos、/covers、/publish 落到默认平台
    const rawTab = (segments[3] === 'copy' ? 'raw' : segments[3]) as PostTab | undefined
    const postTab = rawTab && VALID_POST_TABS.has(rawTab) ? rawTab : null
    return {
      view: 'projects',
      projectId,
      postId,
      postTab,
      dir: params.get('dir') || '',
      part: params.get('dir') ? 'files' : WORK_TABS.find((t) => t === params.get('part')) || 'cover',
    }
  }

  return {
    view: 'projects',
    projectId: null,
    postId: null,
    postTab: null,
    dir: '',
    part: 'cover',
  }
}

export function buildProjectPath(
  projectId: string | null,
  postId?: string | null,
  postTab?: PostTab | null,
  dir?: string,
  part?: WorkTab,
): string {
  if (!projectId) return '/'
  let p = `/projects/${encodeURIComponent(projectId)}`
  if (postId) {
    p += `/${encodeURIComponent(postId)}`
    if (postTab) p += `/${encodeURIComponent(postTab)}`
    if (dir) p += `?${new URLSearchParams({ dir })}`
    else if (part && part !== 'cover') p += `?${new URLSearchParams({ part })}`
  }
  return p
}

export const buildCreatePath = (projectId: string) => `/create/${encodeURIComponent(projectId)}`
export const buildTopicsPath = (projectId: string, topic?: string | null) => `/topics/${encodeURIComponent(projectId)}${topic ? `/${encodeURIComponent(topic)}` : ''}`
export const buildConnectorsPath = (projectId: string) => `/connectors/${encodeURIComponent(projectId)}`
export const buildFinancePath = (projectId: string) => `/finance/${encodeURIComponent(projectId)}`
export const buildResearchPath = (projectId: string, file?: string | null) =>
  `/research/${encodeURIComponent(projectId)}${file ? `?${new URLSearchParams({ file })}` : ''}`
export const buildSkillsPath = (skill?: string | null, owner?: string | null) =>
  `/skills${skill ? `/${encodeURIComponent(skill)}` : ''}${owner ? `?${new URLSearchParams({ account: owner })}` : ''}`

export const buildVoicesPath = (owner?: string | null) => `/voices${owner ? `?${new URLSearchParams({ account: owner })}` : ''}`

export function buildReferencesPath(projectId: string | null, opts?: { category?: string; tag?: string; q?: string }): string {
  const params = new URLSearchParams()
  if (opts?.category && opts.category !== '全部') params.set('cat', opts.category)
  if (opts?.tag && opts.tag !== '全部') params.set('tag', opts.tag)
  if (opts?.q && opts.q.trim()) params.set('q', opts.q.trim())
  const qs = params.toString()
  const base = projectId ? `/references/${encodeURIComponent(projectId)}` : '/references'
  return qs ? `${base}?${qs}` : base
}

export function buildAssetsPath(
  assetTab: AssetTab = 'all',
  opts?: { owner?: string | null; tag?: string; q?: string },
): string {
  const params = new URLSearchParams()
  if (opts?.owner) params.set('account', opts.owner)
  if (opts?.tag && opts.tag !== '全部') params.set('tag', opts.tag)
  if (opts?.q && opts.q.trim()) params.set('q', opts.q.trim())
  const qs = params.toString()
  const base = assetTab === 'all' ? '/assets' : `/assets/${assetTab}`
  return qs ? `${base}?${qs}` : base
}

export function buildCalendarPath(projectId?: string | null, month?: string): string {
  const base = projectId ? `/calendar/${encodeURIComponent(projectId)}` : '/calendar'
  return month ? `${base}?month=${month}` : base
}

export function useStudioRoute() {
  const [route, setRoute] = useState<StudioRoute>(() =>
    parseRoute(window.location.pathname, window.location.search),
  )

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRoute(window.location.pathname, window.location.search))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    const url = new URL(to, window.location.origin)
    const before = window.location.pathname
    const nextUrl = `${url.pathname}${url.search}`
    const currentUrl = `${window.location.pathname}${window.location.search}`
    if (nextUrl !== currentUrl) {
      if (options?.replace) {
        window.history.replaceState(null, '', nextUrl)
      } else {
        window.history.pushState(null, '', nextUrl)
        // 换了页面从头看；同一条作品里换平台不动
        const page = (p: string) => p.split('/').slice(0, 4).join('/')
        if (page(before) !== page(url.pathname)) window.scrollTo({ top: 0, behavior: 'instant' })
      }
    }
    setRoute(parseRoute(url.pathname, url.search))
  }, [])

  return { route, navigate }
}
