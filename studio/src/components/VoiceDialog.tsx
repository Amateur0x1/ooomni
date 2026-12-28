import { useEffect, useRef, useState } from 'react'
import { Loader2, Mic, Square, Upload, X } from 'lucide-react'
import { OwnerSelect } from '@/components/OwnerSelect'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { toBase64, toWav } from '@/lib/wav'
import { cn } from '@/lib/utils'
import type { VoiceItem, VoiceLibrary } from '@/components/VoicesPage'

const FIELD = 'mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
// 照着念一遍大约 15 秒
const READ = '大家好，今天想跟你们聊一件小事。最近我一直在试新的做事方法，有些挺顺的，有些也走了弯路。你要是也遇到过，咱们就慢慢说，不着急。'
const MIN = 5
const MAX = 30

type Way = 'record' | 'upload' | 'preset'

/** 加一个音色，或者改一个；存好了返回 true */
export function VoiceDialog({ voice, owner, accounts, presets, onSave, onClose }: {
  voice: VoiceItem | null
  owner: string
  accounts: { id: string; name: string }[]
  presets: VoiceLibrary['presets']
  onSave: (body: Record<string, unknown>) => Promise<void>
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [way, setWay] = useState<Way>(voice?.kind === 'preset' ? 'preset' : 'record')
  const [name, setName] = useState(voice?.name || '')
  const [account, setAccount] = useState(voice ? voice.account : owner)
  const [said, setSaid] = useState(voice?.said || '')
  const [style, setStyle] = useState(voice?.style || '')
  const [speaker, setSpeaker] = useState(presets[0]?.id || '')
  const [rights, setRights] = useState('')
  const [take, setTake] = useState<{ wav: Blob; seconds: number; url: string } | null>(null)
  const [since, setSince] = useState(0) // 开始录的时间，0 是没在录
  const [elapsed, setElapsed] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const closed = useRef(false)

  useEffect(() => {
    ref.current?.showModal()
    closed.current = false
    return () => {
      closed.current = true
      recorder.current?.stream.getTracks().forEach((t) => t.stop())
    }
  }, [])
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url) }, [take])
  useEffect(() => {
    if (!since) return
    const t = setInterval(() => {
      const s = (Date.now() - since) / 1000
      setElapsed(s)
      if (s >= MAX - 0.5) recorder.current?.stop()
    }, 100)
    return () => clearInterval(t)
  }, [since])

  const accept = async (source: Blob) => {
    try {
      const t = await toWav(source)
      if (closed.current) return
      if (t.seconds < MIN || t.seconds > MAX) throw new Error(`录音 ${t.seconds.toFixed(1)} 秒，要 ${MIN} 到 ${MAX} 秒，10 到 20 秒最好`)
      setTake({ ...t, url: URL.createObjectURL(t.wav) })
      setError('')
    } catch (e) {
      if (!closed.current) setError(e instanceof Error ? e.message : String(e))
    }
  }

  const record = async () => {
    setError('')
    let stream: MediaStream
    try {
      // 要原声，不要浏览器的降噪和自动音量，那些会让声音变样
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch {
      return setError('用不了麦克风。在浏览器地址栏左边允许这个页面用麦克风，再试一次')
    }
    if (closed.current) return stream.getTracks().forEach((t) => t.stop())
    setTake(null)
    const r = new MediaRecorder(stream)
    const parts: Blob[] = []
    r.ondataavailable = (e) => parts.push(e.data)
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop())
      setSince(0)
      if (!closed.current) void accept(new Blob(parts, { type: r.mimeType }))
    }
    recorder.current = r
    r.start()
    setElapsed(0)
    setSince(Date.now())
  }

  const pick = (next: Way) => {
    recorder.current?.state === 'recording' && recorder.current.stop()
    setWay(next)
    setTake(null)
    setError('')
  }

  const words = way === 'record' ? READ : said
  const ready = voice ? true : way === 'preset' ? Boolean(speaker) : Boolean(take && rights && words.trim())

  return (
    <dialog ref={ref} aria-label={voice ? '修改音色' : '加音色'} onClose={onClose} className="m-auto w-[min(32rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60">
      <form
        className="flex max-h-[88vh] flex-col"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            if (voice) await onSave({ op: 'edit', name: voice.name, to: name, account, ...(voice.kind === 'clone' ? { said } : { style }) })
            else if (way === 'preset') await onSave({ op: 'add', kind: 'preset', name, account, speaker, style })
            else await onSave({ op: 'add', kind: 'clone', name, account, rights, said: words, wav: await toBase64(take!.wav) })
            ref.current?.close()
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err))
            setBusy(false)
          }
        }}
      >
        <header className="flex items-center border-b border-border px-5 py-4">
          <h2 className="flex-1 text-base font-bold">{voice ? '修改音色' : '加音色'}</h2>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="关闭" onClick={() => ref.current?.close()}>
            <X className="h-4 w-4" />
          </Button>
        </header>

        <div className="space-y-4 overflow-y-auto p-5 text-sm">
          {!voice && (
            <div role="group" aria-label="从哪里来" className="flex gap-0.5 rounded-lg border border-border bg-muted/60 p-0.5">
              {([['record', '现在录'], ['upload', '用录音文件'], ['preset', '自带音色']] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={way === key} onClick={() => pick(key)} className={cn('flex-1 cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium', way === key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground', FOCUS)}>
                  {label}
                </button>
              ))}
            </div>
          )}

          {!voice && way === 'record' && (
            <div className="rounded-xl border border-border p-4">
              <p className="text-xs text-muted-foreground">找个安静的地方，照着念一遍。你用什么语气念，它以后就用什么语气。</p>
              <p className="mt-2 text-base leading-relaxed">{READ}</p>
              <div className="mt-3 flex items-center gap-3">
                <Button type="button" size="sm" variant={since ? 'outline' : 'default'} onClick={() => (since ? recorder.current?.stop() : void record())}>
                  {since ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-3.5 w-3.5" />}
                  {since ? '念完了' : take ? '重录' : '开始录'}
                </Button>
                {since > 0 && <span className="text-xs tabular-nums text-muted-foreground" role="status">正在录 {elapsed.toFixed(0)} 秒</span>}
              </div>
            </div>
          )}
          {!voice && way === 'upload' && (
            <>
              <label className={cn('flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-5 text-muted-foreground hover:border-primary/50 hover:text-foreground focus-within:ring-2 focus-within:ring-ring')}>
                <Upload className="h-4 w-4" />
                {take ? '换一个文件' : '选一段 10 到 20 秒的录音，只有一个人说话，没有音乐'}
                <input
                  type="file"
                  accept="audio/*,.m4a"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) void accept(f)
                  }}
                />
              </label>
              <label className="block font-medium">
                录音里说的原话
                <textarea rows={3} value={said} placeholder="一个字都不差，它靠这个学你的发音" onChange={(e) => setSaid(e.target.value)} className={FIELD} />
              </label>
            </>
          )}
          {take && (
            <div>
              <audio src={take.url} controls className="h-9 w-full" />
              <p className="mt-1 text-xs text-muted-foreground">{take.seconds.toFixed(1)} 秒，先听一下清不清楚。</p>
            </div>
          )}
          {!voice && way === 'preset' && (
            <div className="font-medium">
              选一个
              <Select label="自带音色" value={speaker} options={presets.map((p) => ({ value: p.id, label: p.text }))} onChange={setSpeaker} className="mt-1.5 w-full font-normal" />
            </div>
          )}

          <label className="block font-medium">
            名字
            <input required maxLength={40} value={name} placeholder={way === 'preset' ? '比如：沉稳旁白' : '比如：我的声音，聊天'} onChange={(e) => setName(e.target.value)} className={FIELD} />
          </label>
          {voice?.kind === 'clone' && (
            <label className="block font-medium">
              录音里说的原话
              <textarea rows={3} required value={said} onChange={(e) => setSaid(e.target.value)} className={FIELD} />
            </label>
          )}
          {way === 'preset' && (
            <label className="block font-medium">
              用什么语气
              <input value={style} maxLength={200} placeholder="可以不写。比如：慢一点，像聊天" onChange={(e) => setStyle(e.target.value)} className={FIELD} />
            </label>
          )}
          <div className="flex items-center justify-between gap-3 font-medium">
            给谁用
            <OwnerSelect accounts={accounts} value={account} onChange={setAccount} className="font-normal" />
          </div>
          {!voice && way !== 'preset' && (
            <fieldset>
              <legend className="font-medium">这是谁的声音</legend>
              <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1.5">
                {[['own', '我本人的'], ['allowed', '别人的，本人已经同意']].map(([key, label]) => (
                  <label key={key} className="flex cursor-pointer items-center gap-2">
                    <input type="radio" name="rights" checked={rights === key} onChange={() => setRights(key)} className="accent-[var(--primary-ink)]" />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {voice && voice.used.length > 0 && <p className="text-xs text-muted-foreground">改名字，用着它的作品会一起改。改{voice.kind === 'clone' ? '原话' : '语气'}，那些作品下次生成会全部重念。</p>}
          {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
        </div>

        <footer className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>取消</Button>
          <Button type="submit" disabled={busy || since > 0 || !ready || !name.trim()}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {voice ? '保存' : '加进音色库'}
          </Button>
        </footer>
      </form>
    </dialog>
  )
}
