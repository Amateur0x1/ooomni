import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Mic, Pause, Play, Square, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { openMic, type Mic as OpenMic } from '@/lib/recorder'
import { toBase64, toWav } from '@/lib/wav'
import { cn } from '@/lib/utils'

export interface Take { id: string; line: string; text: string; seconds: number; at: string; warn: string; url: string; raw: string }
export interface RecordLine { line: string; n: number; section: string; text: string; use: string; ai: string; takes: Take[] }
export interface Recording { lines: RecordLine[]; others: Take[] }
export type RecordChange = { take: { line: string; text: string; raw: string; wav: string } } | { use: { line: string; id: string } } | { drop: string }

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const MIC = 'ooomni:mic'
const MAX = 40

/** 录音：看着大字一句一句录，每一遍都留着，用哪一遍随时换 */
export function VoiceRecord({ data, target, onSave }: { data: Recording; target: string; onSave: (change: RecordChange) => Promise<boolean> }) {
  const { lines, others } = data
  const [picked, setPicked] = useState(target)
  const [state, setState] = useState<'idle' | 'opening' | 'recording' | 'saving'>('idle')
  const [since, setSince] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [mic, setMic] = useState<OpenMic | null>(null)
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState<{ line: string; text: string; blob: Blob } | null>(null)
  const [playing, setPlaying] = useState('')
  const micNow = useRef<OpenMic | null>(null)
  const gone = useRef(false)
  const leave = useRef(() => {}) // 录到一半切走：把录到的存好，再关麦克风
  const meter = useRef<HTMLSpanElement>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const stage = useRef<HTMLDivElement>(null)

  const index = Math.max(0, lines.findIndex((l) => l.line === picked))
  const line = lines[index]
  const recording = state === 'recording'

  useEffect(() => {
    gone.current = false
    stage.current?.focus({ preventScroll: true })
    return () => {
      gone.current = true
      leave.current()
    }
  }, [])

  const switchMic = async (id: string) => {
    micNow.current?.close()
    micNow.current = null
    setMic(null)
    const opened = await openMic(id, () => {
      micNow.current = null
      setMic(null)
      setState('idle')
      setError('麦克风断开了，接好再录这一句')
    })
    if (gone.current) return opened.close()
    micNow.current = opened
    setMic(opened)
    setMics((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId))
    return opened
  }

  const keep = useCallback(async (take: { line: string; text: string; blob: Blob }) => {
    setState('saving')
    try {
      const { wav } = await toWav(take.blob)
      const ok = await onSave({ take: { line: take.line, text: take.text, raw: await toBase64(take.blob), wav: await toBase64(wav) } })
      setUnsaved(ok ? null : take)
    } catch (e) {
      setUnsaved(take)
      setError(e instanceof Error ? e.message : String(e))
    }
    setState('idle')
  }, [onSave])

  const stop = useCallback(async () => {
    const m = micNow.current
    if (!m || !line) return
    setState('saving')
    await keep({ line: line.line, text: line.text, blob: await m.stop() })
  }, [keep, line])

  leave.current = () => {
    const m = micNow.current
    if (recording && m && line) void m.stop().then((blob) => keep({ line: line.line, text: line.text, blob })).finally(m.close)
    else m?.close()
  }

  const start = async () => {
    if (!line || state !== 'idle') return
    audio.current?.pause()
    setError('')
    setUnsaved(null)
    try {
      setState('opening')
      const m = micNow.current || (await switchMic(localStorage.getItem(MIC) || ''))
      if (!m) return
      m.start()
      setElapsed(0)
      setSince(Date.now())
      setState('recording')
    } catch (e) {
      setState('idle')
      setError((e as Error)?.name === 'NotAllowedError' ? '用不了麦克风。在浏览器地址栏左边允许这个页面用麦克风，再试一次' : '麦克风打不开，换一个试试，或者用 Chrome 打开')
    }
  }

  useEffect(() => {
    if (!mic) return
    let frame = 0
    const tick = () => {
      if (meter.current) meter.current.style.transform = `scaleX(${Math.min(1, Math.sqrt(mic.level()))})`
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [mic])

  useEffect(() => {
    if (!recording) return
    const t = setInterval(() => {
      const s = (Date.now() - since) / 1000
      setElapsed(s)
      if (s >= MAX) void stop()
    }, 100)
    return () => clearInterval(t)
  }, [recording, since, stop])

  const go = (to: number) => {
    if (state !== 'idle' || !lines[to]) return
    audio.current?.pause()
    setPicked(lines[to].line)
    setUnsaved(null)
    setError('')
  }
  const play = (id: string, url: string) => {
    const a = audio.current
    if (!a || !url || state !== 'idle') return
    if (playing === id) return a.pause()
    a.src = url
    void a.play().then(() => setPlaying(id), () => setError('这段声音打不开'))
  }
  const change = (c: RecordChange) => {
    audio.current?.pause()
    void onSave(c)
  }

  const listen = (id: string, url: string, label: string) => (
    <button type="button" aria-label={playing === id ? '停下' : label} disabled={state !== 'idle'} onClick={() => play(id, url)} className={cn('flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border hover:bg-accent disabled:opacity-40', playing === id && 'bg-primary text-primary-foreground', FOCUS)}>
      {playing === id ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}
    </button>
  )
  const remove = (t: Take) => (
    <span className="flex shrink-0">
      {t.raw && <a href={t.raw} download={`${t.text.slice(0, 12)}-原声.wav`} title="下载原声" aria-label="下载原声" className={cn('rounded p-1.5 text-muted-foreground hover:text-foreground', FOCUS)}><Download className="h-3.5 w-3.5" /></a>}
      <button type="button" title="删掉这遍" aria-label="删掉这遍" disabled={state !== 'idle'} onClick={() => change({ drop: t.id })} className={cn('cursor-pointer rounded p-1.5 text-muted-foreground hover:text-foreground', FOCUS)}><Trash2 className="h-3.5 w-3.5" /></button>
    </span>
  )

  if (!line) return <p className="px-5 pb-5 text-sm text-muted-foreground">先在「对稿」里写好稿子，再来录。</p>

  const mine = lines.filter((l) => l.use).length
  const empty = lines.filter((l) => !l.use && !l.ai).length
  const current = line.use ? line.takes.find((t) => t.id === line.use) : null
  return (
    <div>
      <audio ref={audio} onEnded={() => setPlaying('')} onPause={() => setPlaying('')} />
      <div
        ref={stage}
        tabIndex={0}
        role="group"
        aria-label="录音。空格开始和停下，回车听，左右换句"
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
          const act: Record<string, () => void> = {
            ' ': () => void (recording ? stop() : start()),
            Enter: () => (current ? play(current.id, current.url) : play('ai', line.ai)),
            ArrowLeft: () => go(index - 1),
            ArrowRight: () => go(index + 1),
          }
          if (!act[e.key]) return
          e.preventDefault()
          act[e.key]()
        }}
        onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) stage.current?.focus({ preventScroll: true }) }}
        className={cn('mx-5 rounded-xl border bg-muted/40 px-5 py-5 text-center', recording ? 'border-red-500' : 'border-border', FOCUS)}
      >
        <p className="text-xs tabular-nums text-muted-foreground">{line.section && `${line.section}　`}{line.n} / {lines.length}</p>
        <p className="mt-4 min-h-5 truncate text-sm text-muted-foreground">{lines[index - 1]?.text}</p>
        <p className="mx-auto my-3 max-w-[24em] text-balance text-2xl font-semibold leading-relaxed">{line.text}</p>
        <p className="min-h-5 truncate text-sm text-muted-foreground">{lines[index + 1]?.text}</p>

        <div className="mt-5 flex items-center justify-center gap-4">
          <Button variant="ghost" size="icon" aria-label="上一句" disabled={!index || state !== 'idle'} onClick={() => go(index - 1)}><ChevronLeft className="h-5 w-5" /></Button>
          <button
            type="button"
            aria-label={recording ? '录好了' : '开始录'}
            disabled={state === 'opening' || state === 'saving'}
            onClick={() => void (recording ? stop() : start())}
            className={cn('flex h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-700 disabled:opacity-50', FOCUS)}
          >
            {recording ? <Square className="h-5 w-5 fill-current" /> : <Mic className="h-6 w-6" />}
          </button>
          <Button variant="ghost" size="icon" aria-label="下一句" disabled={index === lines.length - 1 || state !== 'idle'} onClick={() => go(index + 1)}><ChevronRight className="h-5 w-5" /></Button>
        </div>
        <p role="status" className="mt-3 text-xs tabular-nums text-muted-foreground">
          {recording ? `在录 ${elapsed.toFixed(1)} 秒，念完按空格` : state === 'opening' ? '正在打开麦克风' : state === 'saving' ? '正在存' : '空格 录和停　回车 听　← → 换句'}
        </p>
        {mic && (
          <div onClick={(e) => e.stopPropagation()} className="mx-auto mt-3 flex max-w-sm items-center gap-3">
            <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-border"><span ref={meter} className="block h-full origin-left rounded-full bg-primary" /></span>
            {mics.length > 1 ? (
              <Select
                label="用哪个麦克风"
                value={mic.id}
                disabled={state !== 'idle'}
                options={mics.map((m) => ({ value: m.deviceId, label: m.label }))}
                onChange={(id) => {
                  localStorage.setItem(MIC, id)
                  switchMic(id).catch(() => setError('这个麦克风打不开，换一个'))
                }}
                className="h-8 max-w-48 text-xs"
              />
            ) : <span className="truncate text-xs text-muted-foreground">{mic.name}</span>}
          </div>
        )}
      </div>

      {error && <p role="alert" className="px-5 pt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {unsaved && state === 'idle' && (
        <div className="flex items-center gap-3 px-5 pt-3 text-sm">
          <span className="flex-1">刚才那遍没有存上。</span>
          <Button size="sm" variant="outline" onClick={() => void keep(unsaved)}>再存一次</Button>
        </div>
      )}

      {(line.takes.length > 0 || line.ai) && (
        <ul aria-label="这一句的声音" className="mx-5 mt-3 divide-y divide-border rounded-lg border border-border">
          {[...line.takes].reverse().map((t, i) => (
            <li key={t.id} className="flex items-center gap-3 px-3.5 py-2">
              {listen(t.id, t.url, '听这遍')}
              <span className="min-w-0 flex-1 text-sm">我录的第 {line.takes.length - i} 遍<span className="ml-2 text-xs tabular-nums text-muted-foreground">{t.seconds.toFixed(1)} 秒</span>{t.warn && <span className="ml-2 text-xs text-red-600 dark:text-red-400">{t.warn}</span>}</span>
              {t.id === line.use ? <span className="text-xs text-primary">在用</span> : <Button size="sm" variant="outline" disabled={state !== 'idle'} onClick={() => change({ use: { line: line.line, id: t.id } })}>用这遍</Button>}
              {remove(t)}
            </li>
          ))}
          {line.ai && (
            <li className="flex items-center gap-3 px-3.5 py-2">
              {listen('ai', line.ai, '听 AI 念的')}
              <span className="min-w-0 flex-1 text-sm">AI 念的</span>
              {line.use ? <Button size="sm" variant="outline" disabled={state !== 'idle'} onClick={() => change({ use: { line: line.line, id: '' } })}>用 AI 的</Button> : <span className="text-xs text-primary">在用</span>}
            </li>
          )}
        </ul>
      )}

      <p className="px-5 pb-2 pt-5 text-xs text-muted-foreground">
        {mine ? `${mine} 句用我的录音` : '还没有自己录的'}{lines.length - mine - empty > 0 && `，${lines.length - mine - empty} 句用 AI`}{empty > 0 && `，${empty} 句还没有声音`}
      </p>
      <ol className="max-h-80 overflow-y-auto border-t border-border py-1">
        {lines.map((l, i) => (
          <li key={l.line}>
            <button type="button" aria-current={i === index} disabled={state !== 'idle'} onClick={() => { go(i); stage.current?.focus(); stage.current?.scrollIntoView({ block: 'nearest' }) }} className={cn('flex w-full cursor-pointer items-center gap-3 px-5 py-1.5 text-left text-sm hover:bg-accent', i === index && 'bg-primary/10', FOCUS)}>
              <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">{l.n}</span>
              <span className="min-w-0 flex-1 truncate">{l.text}</span>
              <span className={cn('shrink-0 text-xs', l.use ? 'text-primary' : 'text-muted-foreground')}>{l.use ? '我录的' : l.ai ? 'AI' : '没有'}</span>
            </button>
          </li>
        ))}
      </ol>

      {others.length > 0 && (
        <section className="border-t border-border px-5 py-4">
          <h3 className="text-xs font-semibold">稿子改过，这些录音没有对上哪一句</h3>
          <ul className="mt-2 divide-y divide-border">
            {others.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2">
                {listen(t.id, t.url, '听这段')}
                <span className="min-w-0 flex-1 truncate text-sm">{t.text}</span>
                <Button size="sm" variant="outline" disabled={state !== 'idle'} title={line.text} onClick={() => change({ use: { line: line.line, id: t.id } })}>给第 {line.n} 句用</Button>
                {remove(t)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
