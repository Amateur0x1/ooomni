import { useState } from 'react'
import { PlatformLogo } from '@/components/PlatformLogo'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatNumber } from '@/lib/analytics'
import { offText, saveLesson, type ForecastData, type ForecastRow, type ForecastSide, type Guess } from '@/lib/forecast'
import { assetFolderLabel } from '@/lib/platformAssets'

function leanText(s: ForecastSide) {
  if (s.lean == null) return ''
  if (s.lean > 1.15) return `，习惯猜高 ${s.lean.toFixed(1)} 倍`
  if (s.lean < 0.87) return `，习惯猜低 ${(1 / s.lean).toFixed(1)} 倍`
  return '，没有明显偏高偏低'
}

function Side({ name, side }: { name: string; side: ForecastSide }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-muted-foreground">{name}一般差</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{side.off == null ? '—' : `${side.off.toFixed(1)} 倍`}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {side.count ? `${side.count} 条里猜准 ${side.hits} 条${leanText(side)}` : '还没有结果'}
      </p>
      {side.recent != null && side.before != null && (
        <p className="mt-1 text-xs text-muted-foreground">
          最近 5 条差 {side.recent.toFixed(1)} 倍，之前差 {side.before.toFixed(1)} 倍
        </p>
      )}
    </Card>
  )
}

function guessText(g: Guess | null, row: ForecastRow) {
  if (!g) return '没猜'
  if (g.hidden) return '你猜完才给看'
  if (g.late) return '发布后才猜，不算'
  return (
    <>
      <span className="text-foreground">{formatNumber(g.views)}</span>
      {row.actual && g.off && <span className="block text-xs">{offText(g.views!, row.actual.views, g.off)}</span>}
    </>
  )
}

function Lesson({ row, projectId, onSaved }: { row: ForecastRow; projectId: string; onSaved: (d: ForecastData) => void }) {
  const [text, setText] = useState(row.lesson)
  const [error, setError] = useState('')
  return (
    <form
      className="mt-3 space-y-1"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          onSaved(await saveLesson(projectId, row.item, row.platform, text))
          setError('')
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err))
        }
      }}
    >
      {(row.me?.why || row.ai?.why) && (
        <p className="text-xs text-muted-foreground">
          {row.me?.why && `我当时想：${row.me.why}`}
          {row.me?.why && row.ai?.why && <br />}
          {row.ai?.why && `AI 当时想：${row.ai.why}`}
        </p>
      )}
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="学到了什么"
          placeholder="差在哪，学到了什么？AI 下次猜之前会先看这句"
          className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm focus:border-primary focus:outline-none"
        />
        {text.trim() !== row.lesson && <Button type="submit" size="sm">记下</Button>}
      </div>
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
    </form>
  )
}

const ORDER = { due: 0, settled: 1, live: 2, waiting: 3 }

/** 预测和真实数字放在一起看 */
export function ForecastReview({ projectId, data, error, onData, onSync }: { projectId: string; data: ForecastData | null; error: string; onData: (d: ForecastData) => void; onSync: () => void }) {
  if (error) return <p role="alert" className="text-sm text-red-500">{error}</p>
  if (!data) return <p className="text-sm text-muted-foreground">正在读</p>
  const rows = data.rows
    .filter((r) => r.me || r.ai)
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || (b.publishedAt || '').localeCompare(a.publishedAt || ''))
  if (!rows.length)
    return (
      <Card className="p-8 text-center text-sm text-muted-foreground">
        还没有预测。在日历上点开一条没发的内容，填上你猜的播放量，发布 7 天后来这里对答案。
      </Card>
    )
  const due = rows.filter((r) => r.state === 'due').length
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Side name="我" side={data.summary.me} />
        <Side name="AI " side={data.summary.ai} />
      </div>
      {due > 0 && (
        <p className="text-sm">
          有 {due} 条发满 7 天了，同步一次数据就能对答案。
          <button type="button" onClick={onSync} className="ml-1 cursor-pointer text-primary hover:underline">去同步</button>
        </p>
      )}
      <Card className="divide-y divide-border">
        {rows.map((r) => (
          <div key={`${r.item}:${r.platform}`} className="p-4">
            <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
              <div className="min-w-52 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <PlatformLogo platform={r.platform} />
                  <span className="min-w-0 truncate" title={r.title}>{r.title}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {assetFolderLabel(r.platform)}
                  {r.publishedAt ? `，${new Date(r.publishedAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })} 发布` : '，还没发'}
                </p>
              </div>
              <dl className="grid w-full grid-cols-3 gap-4 text-sm tabular-nums text-muted-foreground sm:w-96">
                <div><dt className="text-xs">我猜</dt><dd>{guessText(r.me, r)}</dd></div>
                <div><dt className="text-xs">AI 猜</dt><dd>{guessText(r.ai, r)}</dd></div>
                <div>
                  <dt className="text-xs">{r.actual || !r.now ? '实际' : '目前'}</dt>
                  <dd>
                    {r.actual || r.now ? <span className="font-semibold text-foreground">{formatNumber((r.actual || r.now)!.views)}</span> : '—'}
                    {(r.actual || r.now) && <span className="block text-xs">第 {(r.actual || r.now)!.day} 天</span>}
                  </dd>
                </div>
              </dl>
            </div>
            {r.state === 'settled' && <Lesson key={r.lesson} row={r} projectId={projectId} onSaved={onData} />}
          </div>
        ))}
      </Card>
      <p className="text-xs text-muted-foreground">差 1.5 倍以内算猜准。用发布满 7 天后第一次同步到的数字。</p>
    </div>
  )
}
