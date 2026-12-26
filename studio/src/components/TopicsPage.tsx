import { useState } from 'react'
import { PenLine, Trash2 } from 'lucide-react'
import type { HomeAccount } from '@/components/AccountHome'
import { DocEditor } from '@/components/DocEditor'
import { DocListPage } from '@/components/DocListPage'
import { PlatformLogos } from '@/components/PlatformLogo'
import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/ui/date-input'
import { Card } from '@/components/ui/card'
import { createPost, newIdea, removeScheduleItem, saveScheduleItem, type ScheduleItem } from '@/lib/schedule'
import { cn } from '@/lib/utils'
import { COMMAND, HOME } from '@/lib/workspace'

const askText = (a: HomeAccount) =>
  `帮「${a.name}」想几个选题，方向是：（在这里写，没有就删掉这句）。
1. 先运行 ${COMMAND} status -a ${a.id}，再读 ${HOME}/media/${a.id}/account.json（定位、给谁看）和 schedule.json（已有的选题和排期）。
2. 看 ${HOME}/media/${a.id}/research/ 里的调研，和这个号的参考：${COMMAND} refs list -a ${a.id}。
3. 把值得做的加进 schedule.json：date 留空，status 用 idea，note 用 Markdown 写清为什么做、怎么做，依据来自哪份调研也写上。不要和已有的重复，别的条目不要动。`

/** 列表里的一句简介：去掉 Markdown 记号 */
const plain = (s: string) => s.replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/gm, '').replace(/[*`_]{1,3}/g, '').replace(/\s+/g, ' ').trim()

const FIELD = 'h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus:border-primary focus:outline-none'

export function TopicsPage({
  account,
  topicId,
  onOpenTopic,
  onScheduleChange,
  onOpenPost,
  onCreated,
}: {
  account: HomeAccount
  topicId: string | null
  onOpenTopic: (id: string | null) => void
  onScheduleChange: (schedule: ScheduleItem[]) => void
  onOpenPost: (postId: string) => void
  onCreated: (postId: string) => Promise<void>
}) {
  const [kind, setKind] = useState('')
  const [created, setCreated] = useState('')
  const pool = account.schedule.filter((i) => !i.date && i.status !== 'published')
  const kinds = [...new Set(pool.map((i) => i.kind).filter(Boolean))]
  const current = kinds.includes(kind) ? kind : ''
  const shown = current ? pool.filter((i) => i.kind === current) : pool

  const topic = topicId ? account.schedule.find((i) => i.id === topicId) : null
  if (topicId && !topic)
    return (
      <Card className="p-12 text-center text-sm text-muted-foreground">
        这条已经不在了。
        <button type="button" onClick={() => onOpenTopic(null)} className="ml-1 cursor-pointer text-primary hover:underline">回到全部</button>
      </Card>
    )
  if (topic)
    return <Topic key={topic.id} account={account} topic={topic} isNew={created === topic.id} onBack={() => onOpenTopic(null)} onScheduleChange={onScheduleChange} onOpenPost={onOpenPost} onCreated={onCreated} />

  return (
    <DocListPage
      title="灵感与选题"
      subtitle={`${account.name}接下来可以做什么。`}
      askLabel="复制一段话，让 AI 想选题"
      askText={askText(account)}
      placeholder="想到什么，写个标题按回车，接着写"
      onAdd={async (title) => {
        const before = new Set(account.schedule.map((i) => i.id))
        const schedule = await saveScheduleItem(account.id, { ...newIdea(title), kind: current })
        onScheduleChange(schedule)
        const added = schedule.find((i) => !before.has(i.id))
        if (!added) return
        setCreated(added.id)
        onOpenTopic(added.id)
      }}
      filters={kinds.length > 1 ? ['', ...kinds].map((k) => ({ id: k, label: k || '全部', count: k ? pool.filter((i) => i.kind === k).length : pool.length })) : []}
      filter={current}
      onFilter={setKind}
      rows={shown.map((i) => ({
        id: i.id,
        title: i.title,
        intro: plain(i.note || ''),
        side: (i.platforms || i.kind) && (
          <>
            {i.platforms && <PlatformLogos platforms={i.platforms} />}
            {i.kind}
          </>
        ),
      }))}
      onOpen={onOpenTopic}
      empty="还没有灵感。想到什么先记一条，或者从调研里挑。"
    />
  )
}

function Topic({
  account,
  topic,
  isNew,
  onBack,
  onScheduleChange,
  onOpenPost,
  onCreated,
}: {
  account: HomeAccount
  topic: ScheduleItem
  isNew: boolean
  onBack: () => void
  onScheduleChange: (schedule: ScheduleItem[]) => void
  onOpenPost: (postId: string) => void
  onCreated: (postId: string) => Promise<void>
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState(topic.kind)
  const hasPost = account.posts.some((p) => p.id === topic.id)
  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await job()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  // 只改动到的那几项，别的照后台最新的来
  const patch = async (change: Partial<ScheduleItem>) => onScheduleChange(await saveScheduleItem(account.id, change, topic.id))

  return (
    <DocEditor
      value={{ title: topic.title, body: topic.note }}
      onSave={({ title, body }) => patch({ title, note: body })}
      onBack={onBack}
      backLabel="全部灵感与选题"
      autoFocus={isNew}
      placeholder="为什么想做，打算怎么做"
      details={
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <div className="inline-flex items-center gap-2">
            排到哪天
            <DateInput label="排到哪天" clearable value={topic.date} disabled={busy} onChange={(date) => void run(() => patch({ date }))} className="h-8 px-2.5 text-xs" />
          </div>
          <label className="inline-flex items-center gap-2">
            系列
            <input value={kind} placeholder="不分" onChange={(e) => setKind(e.target.value)} onBlur={() => kind.trim() !== topic.kind && void run(() => patch({ kind }))} className={cn(FIELD, 'w-32')} />
          </label>
          {topic.date && <span>已经在日历上了，时间和平台在日历里改。</span>}
          {error && <span role="alert" className="text-red-500">{error}</span>}
        </div>
      }
      actions={(doc, flush) => (
        <>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`删除「${doc.title || topic.title}」？${hasPost ? '作品文件不受影响。' : ''}`)) return
              void run(async () => {
                await flush()
                const schedule = await removeScheduleItem(account.id, topic.id)
                onBack()
                onScheduleChange(schedule)
              })
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            删除
          </Button>
          <Button
            size="sm"
            disabled={busy}
            title={hasPost ? undefined : '建好作品文件夹，把这里写的带过去'}
            onClick={() =>
              void run(async () => {
                if (!(await flush())) return
                if (hasPost) onOpenPost(topic.id)
                else await onCreated(await createPost(account.id, { from: topic.id, title: doc.title, note: doc.body }))
              })
            }
          >
            <PenLine className="h-3.5 w-3.5" />
            {hasPost ? '打开作品' : '开始创作'}
          </Button>
        </>
      )}
    />
  )
}
