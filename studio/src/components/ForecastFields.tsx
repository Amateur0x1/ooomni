import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { PlatformLogo } from '@/components/PlatformLogo'
import { formatNumber } from '@/lib/analytics'
import { askAi, offText, type ForecastData, type ForecastRow } from '@/lib/forecast'
import { assetFolderLabel } from '@/lib/platformAssets'
import type { ExtensionPlatform } from '@/lib/xhsExtensionBridge'
import { cn } from '@/lib/utils'

export interface ForecastDraft {
  views: Partial<Record<ExtensionPlatform, string>>
  why?: string
}

function aiText(row: ForecastRow | undefined) {
  if (!row?.ai) return 'AI 还没猜'
  if (row.ai.hidden) return 'AI 猜好了，你填完保存就能看'
  if (row.ai.late) return 'AI 发布后才猜，不算'
  return `AI 猜 ${formatNumber(row.ai.views)}`
}

/** 排期弹窗里的一块：发之前填预测，发之后看结果。跟着弹窗的「保存」一起存。 */
export function ForecastFields({
  projectId,
  item,
  platforms,
  data,
  error,
  locked,
  draft,
  onDraft,
}: {
  projectId: string
  item: string
  platforms: ExtensionPlatform[]
  data: ForecastData | null
  error: string
  locked: boolean
  draft: ForecastDraft
  onDraft: (draft: ForecastDraft) => void
}) {
  const [copied, setCopied] = useState(false)
  const rows = data?.rows.filter((r) => r.item === item) || []
  const shown = locked ? rows.map((r) => r.platform) : platforms
  if (locked && !rows.length) return null
  const open = shown.filter((p) => !locked && !rows.some((r) => r.platform === p && r.state !== 'waiting'))
  const why = draft.why ?? rows.find((r) => r.me?.why)?.me?.why ?? ''
  const aiMissing = open.some((p) => !rows.find((r) => r.platform === p)?.ai)

  return (
    <fieldset className="rounded-xl border border-border p-3 text-xs text-muted-foreground">
      <legend className="px-1">流量预测</legend>
      {error ? (
        <p>{error}</p>
      ) : !data ? (
        <p>正在读</p>
      ) : !shown.length ? (
        <p>先选要发的平台，再猜播放量。</p>
      ) : (
        <div className="space-y-3">
          {open.length > 0 && <p>猜发出去 7 天后的播放量。发布后就不能改了。</p>}
          {shown.map((p) => {
            const row = rows.find((r) => r.platform === p)
            const ref = data.reference[p]
            return (
              <div key={p} className="space-y-1">
                <div className="flex items-center gap-2">
                  <PlatformLogo platform={p} />
                  <span className="min-w-0 flex-1 truncate text-foreground">{assetFolderLabel(p)}</span>
                  {open.includes(p) ? (
                    <input
                      inputMode="decimal"
                      aria-label={`我猜${assetFolderLabel(p)}的播放量`}
                      placeholder="我猜"
                      value={draft.views[p] ?? row?.me?.views ?? ''}
                      onChange={(e) => onDraft({ ...draft, views: { ...draft.views, [p]: e.target.value } })}
                      className="h-8 w-24 rounded-lg border border-border bg-background px-2.5 text-right text-sm tabular-nums text-foreground focus:border-primary focus:outline-none"
                    />
                  ) : (
                    <span className="tabular-nums text-foreground">
                      {row?.actual ? `实际 ${formatNumber(row.actual.views)}` : row?.now ? `目前 ${formatNumber(row.now.views)}` : '已发布'}
                    </span>
                  )}
                </div>
                {open.includes(p) ? (
                  <p className="pl-6">
                    {aiText(row)}
                    {ref && `。以往多在 ${formatNumber(ref.low)}–${formatNumber(ref.high)}，中间值 ${formatNumber(ref.median)}`}
                  </p>
                ) : (
                  <p className="pl-6 tabular-nums">
                    我猜 {row?.me?.views != null ? formatNumber(row.me.views) : '—'}
                    {row?.actual && row.me?.off && `（${offText(row.me.views!, row.actual.views, row.me.off)}）`}，{aiText(row)}
                    {row?.actual && row.ai?.off && `（${offText(row.ai.views!, row.actual.views, row.ai.off)}）`}
                  </p>
                )}
                {row?.ai?.why && <p className="pl-6">AI 的理由：{row.ai.why}</p>}
              </div>
            )
          })}
          {open.length > 0 && (
            <>
              <label className="block space-y-1">
                为什么这么猜
                <textarea
                  rows={2}
                  value={why}
                  placeholder="比如：选题比平时大众，封面有冲突"
                  onChange={(e) => onDraft({ ...draft, why: e.target.value })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                />
              </label>
              {aiMissing && (
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(askAi(projectId, item))
                    setCopied(true)
                    setTimeout(() => setCopied(false), 2000)
                  }}
                  className={cn('inline-flex cursor-pointer items-center gap-1.5 text-primary hover:underline')}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? '复制好了，发给你的 AI' : '复制一句话，让 AI 也猜'}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </fieldset>
  )
}
