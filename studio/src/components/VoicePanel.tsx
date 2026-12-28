import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, Download, Mic, Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { VoiceRecord, type Recording, type RecordChange } from '@/components/VoiceRecord'
import { VoiceScript, type ScriptItem, type VoiceScriptData } from '@/components/VoiceScript'
import { buildVoicesPath } from '@/lib/router'
import { cn } from '@/lib/utils'

type Kind = 'redo' | 'delete' | 'edit' | 'pause'
interface Line { n: number; key: string; mine?: boolean; text: string; section: number; start: number; end: number; pause: number }
interface Mark { key: string; kind: Kind; note: string }
interface VoiceData {
  script: VoiceScriptData
  ai: boolean // 设置里的 AI 配音
  chosen: string
  outdated: boolean
  built: null | { voice: string; seconds: number; madeAt: string; url: string; download: string; sections: { name: string; start: number; end: number; download: string }[]; lines: Line[] }
  recording: Recording
  marks: Mark[]
  ask: string
  voices: { name: string; about: string; account: string; url: string }[]
}

const KINDS: [Kind, string, string][] = [
  ['redo', '重念', '哪里不顺？可以不写'],
  ['delete', '删掉', '为什么删？可以不写'],
  ['edit', '改写', '改成什么？'],
  ['pause', '改停顿', '停久一点，还是短一点？'],
]
const LABEL = Object.fromEntries(KINDS.map(([k, name]) => [k, name])) as Record<Kind, string>
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function CopyButton({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      size="sm"
      variant={primary ? 'default' : 'outline'}
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? '已复制' : label}
    </Button>
  )
}

/** 口播：整条听、按段听、一句一句听，边听边标，标完复制给 AI */
export function VoicePanel({ projectId, postId, active }: { projectId: string; postId: string; active: boolean }) {
  const [data, setData] = useState<VoiceData | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Set<number>>(new Set())
  const [tab, setTab] = useState<'script' | 'record' | 'listen' | null>(null) // 没点过，就看现在走到哪一步
  const [target, setTarget] = useState('') // 从试听点「自己录」过来的那一句
  const [writing, setWriting] = useState(false) // 还没有稿子，自己动手写
  const [editing, setEditing] = useState('') // 正在标的那一句
  const [showVoices, setShowVoices] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [range, setRange] = useState<{ id: string; end: number } | null>(null) // 只播这一段；没有就播到底
  const [trying, setTrying] = useState('')
  const audio = useRef<HTMLAudioElement>(null)
  const sample = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    let alive = true
    const load = () =>
      fetch(`/api/voice?${new URLSearchParams({ projectId, postId })}`, { cache: 'no-store' })
        .then(async (r) => {
          const d = await r.json().catch(() => ({}))
          if (!r.ok) throw new Error(d.error || '口播读不出来')
          return d as VoiceData
        })
        .then((d) => alive && (setData(d), setError('')), (e) => alive && setError(e instanceof Error ? e.message : String(e)))
    void load()
    window.addEventListener('studio:refresh', load)
    window.addEventListener('focus', load) // 从 AI 那边切回来，就是新的
    return () => {
      alive = false
      window.removeEventListener('studio:refresh', load)
      window.removeEventListener('focus', load)
    }
  }, [projectId, postId])

  const save = useCallback(
    async (change: { key: string; kind: Kind | ''; note?: string } | { voice: string } | { items: ScriptItem[]; version: string; approve: boolean } | RecordChange) => {
      try {
        const r = await fetch('/api/voice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ projectId, postId, ...change }) })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || '没有存上')
        setData(d)
        setError('')
        return true
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        return false
      }
    },
    [projectId, postId],
  )

  // 切到别的页签就别再响了
  useEffect(() => {
    if (active) return
    audio.current?.pause()
    sample.current?.pause()
  }, [active])

  // timeupdate 一秒只有几次，会念到下一句去，所以逐帧看
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = () => {
      const a = audio.current
      if (a && !a.seeking) {
        if (range && a.currentTime >= range.end) {
          a.pause()
          a.currentTime = range.end
        }
        setTime(a.currentTime)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, range])

  const built = data?.built
  const play = (id: string, from: number, end?: number) => {
    const a = audio.current
    if (!a) return
    if (playing && (range?.id ?? 'all') === id) return a.pause()
    sample.current?.pause()
    // 停在半路的，接着播
    if ((range?.id ?? 'all') !== id || a.currentTime < from || a.currentTime >= (end ?? built?.seconds ?? 0) - 0.05) a.currentTime = from
    setRange(end === undefined ? null : { id, end })
    void a.play()
  }
  const isOn = (id: string) => playing && (range?.id ?? 'all') === id

  // 停顿的时候算前一句：听完才会想到要标
  const current = built?.lines.filter((l) => l.start <= time + 0.02).at(-1) ?? built?.lines[0]
  const mark = (key: string) => data?.marks.find((m) => m.key === key)
  const started = playing || time > 0

  const setKind = (line: Line, kind: Kind) => {
    const old = mark(line.key)
    if (old?.kind === kind) {
      setEditing('')
      return void save({ key: line.key, kind: '' })
    }
    setEditing(line.key)
    setOpen((s) => new Set(s).add(line.section))
    void save({ key: line.key, kind, note: old?.note })
  }

  const kinds = (line: Line) => (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={`标记第 ${line.n} 句`}>
      {KINDS.filter(([kind]) => !((line.mine || !data?.ai) && kind === 'redo')).map(([kind, label]) => {
        const on = mark(line.key)?.kind === kind
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={on}
            onClick={() => setKind(line, kind)}
            className={cn('cursor-pointer rounded-md border px-2.5 py-1 text-xs', on ? 'border-transparent bg-foreground text-background' : 'border-border hover:bg-accent', FOCUS)}
          >
            {label}
          </button>
        )
      })}
    </div>
  )

  const playButton = (id: string, label: string, onClick: () => void, big = false) => (
    <button
      type="button"
      aria-label={isOn(id) ? '暂停' : label}
      onClick={onClick}
      className={cn('flex shrink-0 cursor-pointer items-center justify-center rounded-full', big ? 'h-10 w-10 bg-primary text-primary-foreground' : 'h-8 w-8 border border-border hover:bg-accent', isOn(id) && !big && 'bg-primary text-primary-foreground', FOCUS)}
    >
      {isOn(id) ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
    </button>
  )

  if (!data) return error ? <Card role="alert" className="px-5 py-4 text-sm text-muted-foreground">口播：{error}</Card> : null

  if (!data.script.version && !writing)
    return (
      <Card className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3.5">
        <Mic className="h-4 w-4 shrink-0 text-primary" />
        <p className="min-w-0 flex-1 basis-60 text-sm">
          <span className="font-semibold">口播</span>
          <span className="ml-2 text-muted-foreground">{data.ai ? '先对稿，定稿后让 AI 用你的声音念，或者自己录。' : '先写好稿子，再一句一句录。'}</span>
        </p>
        <Button size="sm" variant="ghost" onClick={() => setWriting(true)}>自己写</Button>
        <CopyButton text={`用 ooomni voice 给 ${postId} 准备口播：把稿子拆成一句一行，写进 raw/voiceover/script.txt。先不要生成声音，我看过稿子再说。`} label="让 AI 拆稿子" />
      </Card>
    )

  const voiceChanged = data.ai && Boolean(built) && data.chosen !== built?.voice
  const view = tab === 'record' ? 'record' : built ? tab ?? (data.outdated && !voiceChanged ? 'script' : 'listen') : 'script'
  return (
    <Card className="overflow-hidden">
      {built && <audio ref={audio} src={built.url} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onError={() => setError('声音文件打不开，让 AI 重新生成一次')} />}
      <audio ref={sample} onEnded={() => setTrying('')} onPause={() => setTrying('')} />

      <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Mic className="h-4 w-4 text-primary" />口播</h2>
        <div role="tablist" aria-label="口播" className="flex gap-0.5 rounded-lg border border-border bg-muted/60 p-0.5">
          {([['script', '对稿'], ['record', '录音'], ['listen', '试听']] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view === key}
              disabled={key === 'listen' ? !built : key === 'record' && !data.recording.lines.length}
              title={key === 'listen' && !built ? data.ai ? '定稿后让 AI 念出来，或者自己录完，就能听了' : '每一句都录好，就能听了' : undefined}
              onClick={() => { audio.current?.pause(); setTarget(''); setTab(key) }}
              className={cn('cursor-pointer rounded-md px-3 py-1 text-xs font-medium disabled:cursor-default disabled:opacity-40', view === key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground', FOCUS)}
            >
              {label}
            </button>
          ))}
        </div>
          {data.ai && (
          <button type="button" aria-expanded={showVoices} onClick={() => setShowVoices((v) => !v)} className={cn('ml-auto inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-accent', FOCUS)}>
            <span className="truncate">{data.chosen || '选音色'}</span>
            <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform', showVoices && 'rotate-180')} />
          </button>
          )}
      </div>

      {data.ai && showVoices && (
        <div className="mx-5 mt-3 rounded-lg border border-border">
          <ul className="divide-y divide-border">
            {data.voices.map((v) => (
              <li key={v.name} className="flex items-center gap-3 px-3.5 py-2.5">
                <button
                  type="button"
                  disabled={!v.url}
                  aria-label={trying === v.name ? '停下' : `试听 ${v.name}`}
                  title={v.url ? undefined : '还没有试听，让 AI 运行 ooomni voice try'}
                  onClick={() => {
                    const s = sample.current
                    if (!s) return
                    if (trying === v.name) return s.pause()
                    audio.current?.pause()
                    s.src = v.url
                    void s.play().then(() => setTrying(v.name), () => setError('试听打不开'))
                  }}
                  className={cn('flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border hover:bg-accent disabled:cursor-default disabled:opacity-40', FOCUS)}
                >
                  {trying === v.name ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{v.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{v.about}，{v.account ? '这个账号专用' : '公用'}</span>
                </span>
                {v.name === data.chosen ? (
                  <span className="flex items-center gap-1 text-xs text-primary"><Check className="h-3.5 w-3.5" />{voiceChanged ? '下次用' : '在用'}</span>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => void save({ voice: v.name })}>用这个</Button>
                )}
              </li>
            ))}
          </ul>
          <p className="flex flex-wrap gap-x-4 border-t border-border px-3.5 py-2.5 text-xs text-muted-foreground">
            去管理：
            {/* 新标签页打开，这里没保存的稿子不会丢 */}
            <a href={buildVoicesPath(projectId)} target="_blank" rel="noreferrer" className={cn('rounded text-foreground underline underline-offset-2', FOCUS)}>这个账号的音色</a>
            <a href={buildVoicesPath()} target="_blank" rel="noreferrer" className={cn('rounded text-foreground underline underline-offset-2', FOCUS)}>公共音色</a>
          </p>
        </div>
      )}
      {error && <p role="alert" className="px-5 pt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}

      {/* 切去试听只是藏起来，没保存的修改还在 */}
      <div className={cn('mt-4', view !== 'script' && 'hidden')}>
        <VoiceScript script={data.script} spoken={built ? built.lines.map((l) => l.text) : null} start={writing} onSave={(items, version, approve) => save({ items, version, approve })} />
        {!data.ai && data.script.approved && !data.script.ask && (
          <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3.5">
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">定稿了，去录音。</p>
            <Button size="sm" onClick={() => setTab('record')}><Mic className="h-3.5 w-3.5" />开始录</Button>
          </div>
        )}
        {data.script.ask && (
          <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3.5">
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">{data.script.approved ? '定稿了，让 AI 念出来。' : '留的话存好了，让 AI 去改。'}</p>
            <CopyButton primary text={data.script.ask} label="复制给 AI" />
          </div>
        )}
      </div>

      {active && view === 'record' && <div className="mt-4"><VoiceRecord data={data.recording} target={target} onSave={save} /></div>}

      {built && view === 'listen' && (<>
      <div className="flex items-center gap-3 px-5 pt-4">
        {playButton('all', '播放整条', () => play('all', 0), true)}
        <div className="min-w-0 flex-1">
        <input
            type="range"
            aria-label="播放位置"
            aria-valuetext={clock(time)}
            min={0}
            max={built.seconds}
            step={0.1}
            value={Math.min(time, built.seconds)}
            onChange={(e) => {
              if (!audio.current) return
              audio.current.currentTime = Number(e.target.value)
              setRange(null)
              setTime(Number(e.target.value))
            }}
            className="block w-full cursor-pointer accent-[var(--primary-ink)]"
          />
          <p className="mt-1 text-xs tabular-nums text-muted-foreground">
            {clock(time)} / {clock(built.seconds)}　{built.sections.length > 1 && `${built.sections.length} 段，`}{built.lines.length} 句
          </p>
        </div>
        <a href={built.download} download={`${postId}-口播.${/\.wav\?/.test(built.download) ? 'wav' : 'm4a'}`} title="下载整条" aria-label="下载整条" className={cn('rounded-md p-2 text-muted-foreground hover:text-foreground', FOCUS)}>
          <Download className="h-4 w-4" />
        </a>
      </div>

      {started && current && (
        <div className="mx-5 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-muted/60 px-3.5 py-2.5">
          <p className="min-w-0 flex-1 basis-64 text-sm">
            <span className="mr-2 text-xs tabular-nums text-muted-foreground">{current.n}</span>
            {current.text}
          </p>
          {kinds(current)}
        </div>
      )}

      {data.outdated && !voiceChanged && <p className="px-5 pt-3 text-xs text-muted-foreground">{data.ai ? '改过以后还没有重新念，现在听到的是改之前的。定稿后让 AI 再念一次。' : '稿子改过，现在听到的是改之前的。把改过的句子录好，就会更新。'}</p>}

      <ol className="mt-4 border-t border-border">
        {built.sections.map((s, i) => {
          const id = `s${i}`
          const lines = built.lines.filter((l) => l.section === i)
          const count = lines.filter((l) => mark(l.key)).length
          const isOpen = open.has(i) || built.sections.length === 1
          return (
            <li key={i} className="border-b border-border">
              <div className="flex items-center gap-3 px-5 py-2.5">
                {playButton(id, `播放 ${s.name}`, () => play(id, s.start, s.end))}
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen((o) => { const n = new Set(o); if (!n.delete(i)) n.add(i); return n })}
                  className={cn('flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded text-left text-sm', FOCUS)}
                >
                  <span className="truncate font-medium">{s.name}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{clock(s.end - s.start)}</span>
                  {count > 0 && <span className="shrink-0 rounded bg-foreground px-1.5 py-0.5 text-[11px] tabular-nums text-background">{count} 处</span>}
                  <ChevronDown className={cn('ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
                </button>
                <a href={s.download} download title={`下载 ${s.name}`} aria-label={`下载 ${s.name}`} className={cn('rounded text-muted-foreground hover:text-foreground', FOCUS)}>
                  <Download className="h-3.5 w-3.5" />
                </a>
              </div>
              {isOpen && (
                <ol className="pb-2">
                  {lines.map((l) => {
                    const m = mark(l.key)
                    const now = started && current?.key === l.key
                    return (
                      <li key={l.key} className={cn('px-5 py-1.5', now && 'bg-primary/10')}>
                        <div className="flex items-center gap-3">
                          {playButton(l.key, `播放第 ${l.n} 句`, () => play(l.key, l.start, l.end))}
                          <p className={cn('min-w-0 flex-1 text-sm', m?.kind === 'delete' && 'text-muted-foreground line-through')}>
                            <span className="mr-2 inline-block text-xs tabular-nums text-muted-foreground">{l.n}</span>
                            {l.text}
                          </p>
                          <button
                            type="button"
                            title={l.mine ? '重录' : '自己录这一句'}
                            aria-label={l.mine ? `重录第 ${l.n} 句` : `自己录第 ${l.n} 句`}
                            onClick={() => { audio.current?.pause(); setTarget(data.recording.lines.find((r) => (l.mine ? l.key === `me-${r.use}` : r.n === l.n))?.line || ''); setTab('record') }}
                            className={cn('flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-accent', l.mine ? 'text-primary' : 'text-muted-foreground hover:text-foreground', FOCUS)}
                          >
                            <Mic className="h-3.5 w-3.5" />{l.mine && '我录的'}
                          </button>
                          <button
                            type="button"
                            aria-expanded={editing === l.key}
                            onClick={() => setEditing((k) => (k === l.key ? '' : l.key))}
                            className={cn('shrink-0 cursor-pointer rounded-md px-2.5 py-1 text-xs', m ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-accent hover:text-foreground', FOCUS)}
                          >
                            {m ? LABEL[m.kind] : '标记'}
                          </button>
                        </div>
                        {editing === l.key ? (
                          <div className="ml-11 mt-2 flex flex-wrap items-center gap-2 pb-1">
                            {kinds(l)}
                            {m && (
                              <input
                                key={m.kind}
                                defaultValue={m.note}
                                maxLength={500}
                                aria-label="想怎么改"
                                placeholder={KINDS.find(([k]) => k === m.kind)?.[2]}
                                onBlur={(e) => e.target.value.trim() !== m.note && void save({ key: l.key, kind: m.kind, note: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                                  e.currentTarget.blur()
                                  setEditing('')
                                }}
                                className={cn('h-8 min-w-0 flex-1 basis-56 rounded-md border border-border bg-background px-2.5 text-sm', FOCUS)}
                              />
                            )}
                          </div>
                        ) : (
                          m?.note && <p className="ml-11 pb-1 text-xs text-muted-foreground">{m.note}</p>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}
            </li>
          )
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">
          {data.ask ? [data.marks.length && `标了 ${data.marks.length} 句`, voiceChanged && `音色换成「${data.chosen}」`].filter(Boolean).join('，') : '边听边标，标完复制给 AI，它只改你标的那几句。'}
        </p>
        {data.ask && <CopyButton primary text={data.ask} label="复制给 AI" />}
      </div>
      </>)}
    </Card>
  )
}
