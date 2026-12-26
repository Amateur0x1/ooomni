import { Link2, Loader2, Unlink } from 'lucide-react'
import type { HomeAccount } from '@/components/AccountHome'
import { PlatformLogo } from '@/components/PlatformLogo'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { assetFolderLabel, PLATFORMS } from '@/lib/platformAssets'
import { boundPlatforms, useAnalytics, type Analytics } from '@/lib/useAnalytics'
import { cancelAnalyticsSync } from '@/lib/xhsExtensionBridge'
import { cn } from '@/lib/utils'

/** 同步进度、出错提示，以及等着确认是不是这个号的平台 */
export function SyncNotices({ account, analytics }: { account: HomeAccount; analytics: Analytics }) {
  const { data, error, task, syncError, change } = analytics
  return (
    <>
      {(syncError || task || error) && (
        <p role="status" className={cn('rounded-xl border bg-card px-4 py-3 text-sm', syncError || error || task?.status === 'error' ? 'border-primary/50' : 'border-border')}>
          {syncError || error || task?.message}
        </p>
      )}

      {PLATFORMS.filter((p) => data?.pending[p]).map((p) => {
        const w = data!.pending[p]!
        return (
          <Card key={p} className="flex flex-wrap items-center gap-4 border-primary/50 p-4">
            {w.identity?.avatarUrl && <img src={w.identity.avatarUrl} alt="" referrerPolicy="no-referrer" className="h-10 w-10 rounded-full object-cover" />}
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-semibold">
                {w.identity ? `${assetFolderLabel(p)}登录的是「${w.identity.name}」，是「${account.name}」的号吗？` : `没读出${assetFolderLabel(p)}登录的是哪个号，这 ${w.count} 条是「${account.name}」的吗？`}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">读到 {w.count} 条作品。确认后才会记进这个账号。</p>
            </div>
            <Button size="sm" onClick={() => change('confirm', { platform: p })}>是，绑定</Button>
            <Button size="sm" variant="outline" onClick={() => change('discard', { platform: p })}>不是</Button>
          </Card>
        )
      })}
    </>
  )
}

/** 连接器：这个账号在各平台用的是哪个号 */
export function ConnectorsPage({ account }: { account: HomeAccount }) {
  const analytics = useAnalytics(account.id)
  const { data, error, running, sync, change } = analytics
  if (error && !data) return <Card className="p-10 text-center text-sm text-muted-foreground">连接情况读不出来：{error}</Card>
  if (!data) return <div className="flex justify-center p-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="正在读取" /></div>
  const bound = boundPlatforms(data)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            连接器 <span className="text-base font-normal tabular-nums text-muted-foreground">{bound.length}/{PLATFORMS.length}</span>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {bound.length === 0
              ? `连接${account.name}在各平台的号，就能看到数据。点「绑定」，插件会读出浏览器里登录的是哪个号，你确认就行。`
              : `${account.name}在各平台用的号。每次同步都会核对登录的是不是这个号，对不上就不记。`}
          </p>
        </div>
        {running && (
          <Button variant="outline" onClick={() => cancelAnalyticsSync().catch(() => {})}>
            <Loader2 className="h-4 w-4 animate-spin" />
            停止同步
          </Button>
        )}
      </div>

      <SyncNotices account={account} analytics={analytics} />

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {PLATFORMS.map((p) => {
          const b = data.bindings[p]
          return (
            <li key={p} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5">
              <PlatformLogo platform={p} className={cn('h-8 w-8', !b && 'opacity-40')} />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-muted-foreground">{assetFolderLabel(p)}</div>
                <div className={cn('truncate text-sm', b ? 'font-medium' : 'text-muted-foreground')}>{b ? b.name || '已绑定，没读出名字' : '还没绑定'}</div>
              </div>
              {b ? (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-muted-foreground"
                  aria-label={`解绑${assetFolderLabel(p)}`}
                  title="解绑（数据会留着，绑回来还看得到）"
                  onClick={() => window.confirm(`解绑${assetFolderLabel(p)}的「${b.name || '这个号'}」？数据会留着，绑回来还看得到。`) && change('unbind', { platform: p })}
                >
                  <Unlink className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button size="sm" variant="outline" disabled={running} onClick={() => sync([p])}>
                  <Link2 className="h-3.5 w-3.5" />
                  绑定
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
