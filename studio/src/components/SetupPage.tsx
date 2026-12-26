import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, ChevronUp, Folder, FolderCheck, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LOST } from '@/lib/workspace'

interface Look {
  path: string
  parent: string
  exists: boolean
  empty: boolean
  ready: boolean
  problem: string
  folders: string[]
}

const DEFAULT = '~/ooomni-content'
const join = (dir: string, name: string) => `${dir.replace(/[\\/]$/, '')}${dir.includes('\\') ? '\\' : '/'}${name}`

async function read(res: Response) {
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || '出错了，再试一次')
  return data
}

/** 第一次打开：选一个放内容的文件夹 */
export function SetupPage() {
  const [path, setPath] = useState(DEFAULT)
  const [look, setLook] = useState<Look | null>(null)
  const [error, setError] = useState('')
  const [browsing, setBrowsing] = useState(false)
  const [busy, setBusy] = useState(false)

  // 边写边看这个位置行不行
  useEffect(() => {
    const abort = new AbortController()
    const timer = window.setTimeout(() => {
      fetch(`/api/setup?${new URLSearchParams({ path })}`, { signal: abort.signal })
        .then(read)
        .then((d: Look) => {
          setLook(d)
          setError('')
        })
        .catch((e) => {
          if (abort.signal.aborted) return
          setLook(null)
          setError(e instanceof TypeError ? '后台断开了，稍等一下' : e.message)
        })
    }, 150)
    return () => {
      window.clearTimeout(timer)
      abort.abort()
    }
  }, [path])

  // 选好了，或者 AI 用命令选好了，后台就会换成真正的 Studio
  const whenReady = useCallback(async () => {
    const d = await fetch('/api/health').then((r) => r.json(), () => null)
    if (d && !d.setup) window.location.assign('/extension')
  }, [])
  useEffect(() => {
    const timer = window.setInterval(whenReady, 1000)
    return () => window.clearInterval(timer)
  }, [whenReady])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await read(await fetch('/api/setup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) }))
    } catch (err) {
      setError(String((err as Error)?.message || err))
      setBusy(false)
    }
  }

  // 翻文件夹时路过不能用的位置很正常，不用标红
  const problem = error || look?.problem
  const passing = browsing && !error
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-xl">
        <img src="/icon.svg" alt="" className="h-12 w-12" />
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">你的内容放在哪？</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          作品、灵感、参考和素材都会放在这个文件夹里，只在你自己的电脑上。备份或者换电脑，带走它就行。
        </p>
        {LOST && (
          <p role="alert" className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
            找不到原来的文件夹了：<span className="break-all font-mono text-xs">{LOST}</span>。移动过的话，在下面选它的新位置；在移动硬盘上的话，插好就会自动打开。
          </p>
        )}

        <Card className="mt-6 p-5">
          <form onSubmit={submit} className="space-y-4">
            <label className="block space-y-1.5 text-xs text-muted-foreground">
              文件夹
              <input
                value={path}
                onChange={(e) => setPath(e.target.value)}
                spellCheck={false}
                autoCapitalize="off"
                className="h-10 w-full rounded-lg border border-border bg-background px-3 font-mono text-sm text-foreground focus:border-primary focus:outline-none"
              />
            </label>

            {browsing && look && (
              <div className="overflow-hidden rounded-xl border border-border">
                <button type="button" disabled={!look.parent} onClick={() => setPath(look.parent)} className="flex w-full cursor-pointer items-center gap-2 border-b border-border bg-muted/40 px-3 py-2 text-left text-xs text-muted-foreground hover:text-foreground disabled:cursor-default disabled:opacity-50">
                  <ChevronUp className="h-3.5 w-3.5" />
                  上一层
                </button>
                <ul className="max-h-56 overflow-y-auto p-1">
                  {look.folders.map((name) => (
                    <li key={name}>
                      <button type="button" onClick={() => setPath(join(look.path, name))} className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-accent">
                        <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="truncate">{name}</span>
                      </button>
                    </li>
                  ))}
                  {look.folders.length === 0 && <li className="px-2.5 py-2 text-xs text-muted-foreground">{look.exists ? '里面没有别的文件夹' : '这个文件夹还没建，点下面的按钮就会建好'}</li>}
                </ul>
                <button type="button" onClick={() => setPath(join(look.path, 'ooomni-content'))} className="w-full cursor-pointer border-t border-border px-3 py-2 text-left text-xs text-primary hover:bg-accent">
                  在这里新建 ooomni-content
                </button>
              </div>
            )}

            <p role={problem && !passing ? 'alert' : undefined} className={problem && !passing ? 'text-xs text-red-500' : 'flex items-center gap-1.5 text-xs text-muted-foreground'}>
              {problem ||
                (look?.ready ? (
                  <>
                    <FolderCheck className="h-3.5 w-3.5 text-emerald-500" />
                    以前用过的内容文件夹，接着用就行
                  </>
                ) : look?.exists && !look.empty ? (
                  '里面已经有东西，原来的文件都不会动，只会加上缺的文件夹'
                ) : (
                  '会新建这个文件夹'
                ))}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  if (!browsing) setPath(look?.exists ? path : '~')
                  setBrowsing(!browsing)
                }}
              >
                <Folder className="h-4 w-4" />
                {browsing ? '收起' : '换个位置'}
              </Button>
              <Button type="submit" disabled={busy || !look || Boolean(look.problem)}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                {busy ? '正在打开' : '就用这个'}
              </Button>
            </div>
          </form>
        </Card>
        <p className="mt-4 text-xs text-muted-foreground">第 1 步，共 3 步：选文件夹、装插件、新建账号</p>
      </div>
    </main>
  )
}
