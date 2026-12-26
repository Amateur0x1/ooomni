import { useEffect, useState } from 'react'
import { ExternalLink, Trash2, X } from 'lucide-react'
import { PublishInfo } from '@/components/CalendarPublishInfo'
import { ForecastFields, type ForecastDraft } from '@/components/ForecastFields'
import { PlatformLogo } from '@/components/PlatformLogo'
import { Button } from '@/components/ui/button'
import { DateInput, TimeInput } from '@/components/ui/date-input'
import { Select } from '@/components/ui/select'
import { saveGuesses, useForecasts } from '@/lib/forecast'
import { assetFolderLabel, PLATFORMS } from '@/lib/platformAssets'
import type { PostPublishConfig } from '@/lib/publishConfig'
import { removeScheduleItem, saveScheduleItem, STATUS_LABEL, type ScheduleItem, type ScheduleStatus } from '@/lib/schedule'
import { cn } from '@/lib/utils'
import type { ExtensionPlatform } from '@/lib/xhsExtensionBridge'

const FIELD =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none'

/** 在日历里改一条排期。填了日期就在日历上，留空就在「灵感与选题」里。 */
export function ScheduleDialog({
  projectId,
  item: initial,
  isNew,
  published = false,
  hasPost = false,
  config,
  platforms,
  platformTime = '',
  liveKey = null,
  onChange,
  onOpenPost,
  onOpenData,
  onClose,
}: {
  projectId: string
  item: ScheduleItem
  isNew: boolean
  published?: boolean
  hasPost?: boolean
  config?: PostPublishConfig
  platforms?: ExtensionPlatform[]
  platformTime?: string
  liveKey?: string | null
  onChange: (schedule: ScheduleItem[]) => void
  onOpenPost: (postId: string) => void
  onOpenData?: (key: string) => void
  onClose: () => void
}) {
  const [item, setItem] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const forecasts = useForecasts(isNew ? undefined : projectId)
  const [draft, setDraft] = useState<ForecastDraft>({ views: {} })
  const chosen = item.platforms ?? platforms ?? []
  const patch = (p: Partial<ScheduleItem>) => setItem((prev) => ({ ...prev, ...p }))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const run = async (job: () => Promise<ScheduleItem[]>) => {
    setBusy(true)
    setError('')
    try {
      onChange(await job())
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  /** 改过的预测；只改理由就把已经填的数字一起带上 */
  const saveForecast = async () => {
    const mine = (p: ExtensionPlatform) => forecasts.data?.rows.find((r) => r.item === item.id && r.platform === p && r.state === 'waiting')?.me
    const why = draft.why ?? forecasts.data?.rows.find((r) => r.item === item.id && r.me?.why)?.me?.why ?? ''
    const guesses = chosen
      .map((platform) => ({ platform, views: draft.views[platform] ?? String(mine(platform)?.views ?? ''), why }))
      .filter((g) => g.views !== String(mine(g.platform)?.views ?? '') || (g.views && why !== (mine(g.platform)?.why ?? '')))
    if (!guesses.length) return
    await saveGuesses(projectId, item.id, guesses)
    window.dispatchEvent(new Event('studio:forecast'))
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? '新增选题' : '编辑排期'}
        className={cn(
          'max-h-full w-full overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl',
          config ? 'grid max-w-5xl items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]' : 'max-w-md',
        )}
        onSubmit={async (e) => {
          e.preventDefault()
          const saved = await run(async () => {
            // 先存预测：排期一旦改成「已发布」就不能再猜了
            if (!isNew) await saveForecast()
            return saveScheduleItem(projectId, item)
          })
          if (saved) onClose()
        }}
      >
        <div className="min-w-0 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            {isNew ? '新增选题' : /^M\d+$/.test(item.id) ? item.id : '编辑选题'}
          </h2>
          <Button type="button" variant="ghost" size="icon" title="关闭" onClick={() => onClose()}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        <label className="block space-y-1 text-xs text-muted-foreground">
          标题
          <input autoFocus required value={item.title} onChange={(e) => patch({ title: e.target.value })} className={FIELD} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <div className="block space-y-1 text-xs text-muted-foreground">
            <span>日期（留空就先不排）</span>
            <DateInput label="日期" clearable value={item.date} onChange={(date) => patch({ date })} className="w-full" />
          </div>
          <label className="block space-y-1 text-xs text-muted-foreground">
            时间
            <TimeInput label="时间" value={item.time} onChange={(time) => patch({ time })} className="w-full" />
          </label>
          <label className="block space-y-1 text-xs text-muted-foreground">
            系列
            <input value={item.kind} onChange={(e) => patch({ kind: e.target.value })} className={FIELD} />
          </label>
          <label className="block space-y-1 text-xs text-muted-foreground">
            状态
            <Select
              label="状态"
              value={published ? 'published' : item.status}
              disabled={published && item.status !== 'published'}
              options={(Object.keys(STATUS_LABEL) as ScheduleStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
              onChange={(status) => patch({ status })}
              className="h-[38px] w-full"
            />
          </label>
        </div>
        <fieldset className="text-xs text-muted-foreground">
          <legend>发到哪些平台</legend>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {PLATFORMS.map((p) => {
              const on = chosen.includes(p)
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={on}
                  onClick={() => patch({ platforms: on ? chosen.filter((x) => x !== p) : [...chosen, p] })}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    on ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border hover:text-foreground',
                  )}
                >
                  <PlatformLogo platform={p} className={cn(!on && 'opacity-50')} />
                  {assetFolderLabel(p)}
                </button>
              )
            })}
          </div>
        </fieldset>
        <label className="block space-y-1 text-xs text-muted-foreground">
          怎么做
          <textarea rows={5} value={item.note} onChange={(e) => patch({ note: e.target.value })} className={FIELD} />
        </label>
        {!isNew && (
          <ForecastFields
            projectId={projectId}
            item={item.id}
            platforms={chosen}
            data={forecasts.data}
            error={forecasts.error}
            locked={published || initial.status === 'published'}
            draft={draft}
            onDraft={setDraft}
          />
        )}
        {platformTime && (
          <p className="text-xs text-amber-500">
            平台上定的时间是 {platformTime}，和这里不一致，发布前请改成同一个时间。
          </p>
        )}
        {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
        <div className="flex items-center gap-2 pt-1">
          {!isNew && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(`从排期里删除「${item.title}」？作品文件不受影响。`)) return
                if (await run(() => removeScheduleItem(projectId, item.id))) onClose()
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除
            </Button>
          )}
          <span className="flex-1" />
          {liveKey && (
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenData?.(liveKey)}>
              看数据
            </Button>
          )}
          {hasPost && (
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenPost(item.id)}>
              <ExternalLink className="h-3.5 w-3.5" />
              {config ? '去修改配置' : '发布配置'}
            </Button>
          )}
          <Button type="submit" size="sm" disabled={busy}>
            保存
          </Button>
        </div>
        </div>
        {config && <PublishInfo config={config} />}
      </form>
    </div>
  )
}
