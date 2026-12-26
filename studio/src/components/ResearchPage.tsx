import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Loader2, Plus, Trash2 } from 'lucide-react'
import type { HomeAccount } from '@/components/AccountHome'
import { DocEditor } from '@/components/DocEditor'
import { DocListPage } from '@/components/DocListPage'
import { FolderPath } from '@/components/FolderPath'
import { Markdown } from '@/components/Markdown'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { COMMAND, HOME } from '@/lib/workspace'
import { createReport, joinReport, loadReport, removeReport, saveReport, splitReport, type ResearchReport } from '@/lib/research'
import { newIdea, saveScheduleItem, type ScheduleItem } from '@/lib/schedule'

const askText = (a: HomeAccount) =>
  `帮「${a.name}」做一次选题调研，主题是：（在这里写想了解什么）。
1. 先读 ${HOME}/media/${a.id}/account.json（定位、给谁看）和 schedule.json（已有选题）。
2. 用 ${COMMAND} research "<关键词>" --account ${a.id} 抓数据，用法看 ${COMMAND} research --help。再看这个号的参考：${HOME}/references/market/ 里 meta.json 的 projects 含 ${a.id} 的。
3. 结论写成 ${HOME}/media/${a.id}/research/日期-主题.md：先写结论，再写依据和来源。
4. 把值得做的选题加进 schedule.json：date 留空，status 用 idea，note 用 Markdown 写清为什么做、怎么做。不要和已有的重复。`

function Report({ account, report, isNew, onBack, onAdd, onChanged }: { account: HomeAccount; report: ResearchReport; isNew: boolean; onBack: () => void; onAdd: (title: string) => Promise<void>; onChanged: () => Promise<void> }) {
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState('')
  const base = useRef('') // 后台那份现在的样子；存的时候带上，被别处改过就不盖掉
  const page = useRef<HTMLDivElement>(null)
  const picked = useRef('')

  useEffect(() => {
    let alive = true
    loadReport(account.id, report.file).then(
      (b) => {
        if (!alive) return
        base.current = b
        setText(b)
      },
      (e) => alive && setError(String(e?.message || e)),
    )
    return () => {
      alive = false
    }
  }, [account.id, report.file])

  const addIdea = (
    <Button
      size="sm"
      variant="outline"
      title="先选中一句话，会直接当标题"
      onPointerDown={() => {
        const s = window.getSelection()
        const inside = s && page.current?.querySelector('[data-doc-preview]')?.contains(s.anchorNode)
        picked.current = inside ? s.toString().replace(/\s+/g, ' ').trim().slice(0, 60) : ''
      }}
      onClick={() => {
        void onAdd(picked.current).catch((e) => setError(String(e?.message || e)))
        picked.current = ''
      }}
    >
      <Plus className="h-3.5 w-3.5" />
      加到灵感
    </Button>
  )
  const where = <FolderPath path={`${HOME}/media/${account.id}/research/${report.file}`} />

  if (error && text === null) return <p className="text-sm text-muted-foreground">读不出来：{error}</p>
  if (text === null) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label="正在读取" />
  if (report.raw)
    return (
      <div ref={page} className="space-y-5">
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={onBack} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" />
            全部调研
          </button>
          {where}
          <span className="flex-1" />
          {addIdea}
        </div>
        {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
        <Card className="p-6" data-doc-preview><Markdown source={text} breaks /></Card>
      </div>
    )
  return (
    <div ref={page}>
      <DocEditor
        value={splitReport(text, report.title)}
        autoFocus={isNew}
        onSave={async (doc) => {
          const next = joinReport(doc)
          await saveReport(account.id, report.file, next, base.current)
          base.current = next
        }}
        onBack={() => {
          onBack()
          void onChanged()
        }}
        backLabel="全部调研"
        placeholder="看到了什么，说明什么，可以做什么"
        details={<div className="flex flex-wrap items-center gap-3">{where}{error && <span role="alert" className="text-xs text-red-500">{error}</span>}</div>}
        actions={(doc, flush) => (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                if (!window.confirm(`删除「${doc.title}」？会移到 research/.trash，还能找回来。`)) return
                try {
                  await flush()
                  await removeReport(account.id, report.file)
                  onBack()
                  await onChanged()
                } catch (e) {
                  setError(e instanceof Error ? e.message : String(e))
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              删除
            </Button>
            {addIdea}
          </>
        )}
      />
    </div>
  )
}

export function ResearchPage({
  account,
  file,
  onOpenReport,
  onScheduleChange,
  onOpenTopic,
  onChanged,
}: {
  account: HomeAccount
  file: string | null
  onOpenReport: (file: string | null) => void
  onScheduleChange: (schedule: ScheduleItem[]) => void
  onOpenTopic: (id: string) => void
  onChanged: () => Promise<void>
}) {
  const [showRaw, setShowRaw] = useState(false)
  const [created, setCreated] = useState('')
  const reports = account.research.filter((r) => !r.raw)
  const raw = account.research.filter((r) => r.raw)
  const report = account.research.find((r) => r.file === file)

  if (report)
    return (
      <Report
        key={report.file}
        account={account}
        report={report}
        isNew={created === report.file}
        onBack={() => onOpenReport(null)}
        onChanged={onChanged}
        onAdd={async (picked) => {
          const before = new Set(account.schedule.map((i) => i.id))
          const schedule = await saveScheduleItem(account.id, newIdea(picked || `来自调研：${report.title}`, picked ? `来自调研：${report.title}` : ''))
          onScheduleChange(schedule)
          const added = schedule.find((i) => !before.has(i.id))
          if (added) onOpenTopic(added.id)
        }}
      />
    )

  const rawOpen = showRaw && raw.length > 0
  return (
    <DocListPage
      title="调研"
      subtitle={`${account.name}的观众想看什么。读到有用的一句，选中就能加到灵感。`}
      askLabel="复制一段话，让 AI 去调研"
      askText={askText(account)}
      placeholder="想查什么，写个标题按回车，接着写"
      onAdd={async (title) => {
        const next = await createReport(account.id, title)
        setCreated(next)
        await onChanged()
        onOpenReport(next)
      }}
      filters={
        raw.length > 0
          ? [
              { id: '', label: '报告', count: reports.length },
              { id: 'raw', label: '原始数据', count: raw.length },
            ]
          : []
      }
      filter={rawOpen ? 'raw' : ''}
      onFilter={(id) => setShowRaw(id === 'raw')}
      rows={(rawOpen ? raw : reports).map((r) => ({ id: r.file, title: r.title, intro: r.raw ? '' : r.intro, side: r.date }))}
      onOpen={onOpenReport}
      empty="还没有调研。自己写一篇，或者让 AI 去做一次。"
    />
  )
}
