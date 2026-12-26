import { useState, type ReactNode } from 'react'
import { ArrowRight, CheckCircle2, FolderOpen, Loader2, Plug, RefreshCw } from 'lucide-react'
import { CopyText } from '@/components/CopyText'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { ExtensionState } from '@/lib/useExtension'
import { EXTENSION_DIR, EXTENSION_VERSION } from '@/lib/workspace'
import { cn } from '@/lib/utils'

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{n}</span>
      <div className="min-w-0 flex-1 space-y-2.5 pb-7">
        <h3 className="pt-0.5 text-sm font-semibold">{title}</h3>
        {children}
      </div>
    </li>
  )
}

function OpenFolder() {
  const [error, setError] = useState('')
  const open = async () => {
    setError('')
    try {
      const res = await fetch('/api/extension/reveal', { method: 'POST' })
      if (!res.ok) throw new Error((await res.json()).error)
    } catch (e) {
      setError(String((e as Error)?.message || e))
    }
  }
  return (
    <>
      <Button variant="outline" size="sm" onClick={open}>
        <FolderOpen className="h-4 w-4" />
        打开插件所在的文件夹
      </Button>
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
    </>
  )
}

/** 浏览器插件：装没装、怎么装、怎么更新 */
export function ExtensionPage({ extension, hasAccount, onNext }: { extension: ExtensionState; hasAccount: boolean; onNext: () => void }) {
  const { status, version } = extension
  const next = (
    <Button variant={status === 'missing' ? 'ghost' : 'default'} onClick={onNext}>
      {status === 'missing' ? '先跳过' : hasAccount ? '回到账号' : '下一步：新建账号'}
      <ArrowRight className="h-4 w-4" />
    </Button>
  )
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">浏览器插件</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          收藏别人的好作品、把你的作品填进各平台的发布页、带回播放和点赞数据，都靠它。发布键永远由你自己按。
        </p>
      </div>

      <Card role="status" className={cn('flex flex-wrap items-center gap-3 p-5', status === 'ready' && 'border-emerald-500/40')}>
        {status === 'checking' ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : status === 'ready' ? <CheckCircle2 className="h-5 w-5 text-emerald-500" /> : status === 'old' ? <RefreshCw className="h-5 w-5 text-amber-500" /> : <Plug className="h-5 w-5 text-amber-500" />}
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">{{ checking: '正在看装好了没有', missing: '还没连上插件', old: '插件要更新', ready: '插件连上了' }[status]}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {{
              checking: '几秒就好',
              missing: '照下面做，装好以后这里会自己变',
              old: `浏览器里是 ${version}，这里带的是 ${EXTENSION_VERSION}`,
              ready: `版本 ${version}。点浏览器工具栏上的图标，就能打开它的侧边栏`,
            }[status]}
          </div>
        </div>
        {status !== 'checking' && next}
      </Card>

      {status === 'missing' && (
        <ol>
          <Step n={1} title="打开浏览器的扩展程序页面">
            <p className="text-xs text-muted-foreground">网页不能直接打开这个地址，复制后粘贴到 Chrome 的地址栏，按回车。</p>
            <CopyText text="chrome://extensions" />
          </Step>
          <Step n={2} title="打开右上角的「开发者模式」">
            <p className="text-xs text-muted-foreground">插件是从你电脑上直接装的，没有放在应用商店，所以要先打开它。</p>
          </Step>
          <Step n={3} title="把 extension 文件夹拖进那个页面">
            <OpenFolder />
            <p className="text-xs text-muted-foreground">拖不进去的话，点那个页面左上角的「加载已解压的扩展程序」，选这个文件夹：</p>
            <CopyText text={EXTENSION_DIR} />
          </Step>
          <Step n={4} title="回到这一页">
            <p className="text-xs text-muted-foreground">上面会变成「插件连上了」。以前装过、现在连不上的话，在扩展程序页面点一下 Ooomni 卡片上的重新加载，再刷新这一页。</p>
          </Step>
        </ol>
      )}

      {status === 'old' && (
        <Card className="space-y-3 p-5 text-sm">
          <p>打开扩展程序页面，点 Ooomni 卡片上的重新加载，再刷新这一页：</p>
          <CopyText text="chrome://extensions" />
          <p>版本还是没变，说明它是从别的文件夹装的。把它移除，再把这个文件夹拖进去：</p>
          <CopyText text={EXTENSION_DIR} />
          <OpenFolder />
        </Card>
      )}
    </div>
  )
}
