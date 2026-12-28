import { useEffect, useRef, useState } from 'react'
import { AudioLines, Loader2, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react'
import { CopyText } from '@/components/CopyText'
import { OwnerSelect } from '@/components/OwnerSelect'
import { VoiceDialog } from '@/components/VoiceDialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export interface VoiceItem {
  name: string
  kind: 'clone' | 'preset'
  about: string
  account: string // '' 是公用的
  said: string
  style: string
  sample: string
  preview: string
  used: { account: string; post: string }[]
}
export interface VoiceLibrary {
  voices: VoiceItem[]
  presets: { id: string; text: string }[]
  engine: { on: boolean; supported: boolean; quality: string; clone: boolean; preset: boolean }
}

/** 音色库：owner 是哪个账号专用的，null 是公用的 */
export function VoicesPage({ owner, accounts, onChanged, onOpenPost }: { owner: string | null; accounts: { id: string; name: string }[]; onChanged: () => void; onOpenPost: (account: string, post: string) => void }) {
  const [data, setData] = useState<VoiceLibrary | null>(null)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<VoiceItem | 'new' | null>(null)
  const [removing, setRemoving] = useState('') // 再点一下才真的删
  const [making, setMaking] = useState('')
  const [playing, setPlaying] = useState('')
  const audio = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    let alive = true
    const load = () =>
      fetch('/api/voices', { cache: 'no-store' })
        .then(async (r) => {
          const d = await r.json().catch(() => ({}))
          if (!r.ok || !d.voices) throw new Error(d.error || '后台没有这个功能，请重启 Studio 再试')
          return d as VoiceLibrary
        })
        .then((d) => alive && setData(d), (e) => alive && setError(e instanceof Error ? e.message : String(e)))
    void load()
    window.addEventListener('studio:refresh', load)
    return () => {
      alive = false
      window.removeEventListener('studio:refresh', load)
    }
  }, [])

  const send = async (body: Record<string, unknown>) => {
    const r = await fetch('/api/voices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(d.error || '没有存上')
    setData(d)
    setError('')
    if (body.op !== 'preview') onChanged()
    return d as VoiceLibrary
  }
  const act = (body: Record<string, unknown>) => send(body).catch((e) => void setError(e instanceof Error ? e.message : String(e)))

  const play = (url: string) => {
    const a = audio.current
    if (!a) return
    if (playing === url) return a.pause()
    a.src = url
    a.play().then(() => setPlaying(url), () => setError('这段声音打不开'))
  }
  const ownerName = accounts.find((a) => a.id === owner)?.name || owner
  const voices = (data?.voices || []).filter((v) => (v.account || null) === owner)
  const engine = data?.engine

  const listen = (url: string, label: string) => (
    <Button size="sm" variant="outline" onClick={() => play(url)}>
      {playing === url ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="h-3.5 w-3.5 fill-current" />}
      {label}
    </Button>
  )

  return (
    <div className="space-y-6">
      <audio ref={audio} onEnded={() => setPlaying('')} onPause={() => setPlaying('')} />
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl font-bold tracking-tight">{owner ? `${ownerName}的音色` : '公共音色'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{owner ? '只有这个账号做口播时能选。' : '所有账号做口播时都能选。'}同一个人可以存几种语气，录的时候怎么说，念出来就怎么说。</p>
        </div>
        <Button onClick={() => setDialog('new')} disabled={!data}>
          <Plus className="h-4 w-4" />加音色
        </Button>
      </div>

      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {engine && !engine.clone && (
        <Card className="space-y-2 px-5 py-4 text-sm">
          <p>{engine.supported ? '这台电脑还没装念口播的模型（Qwen3-TTS），音色可以先存好。装它要下载约 3.1 GB，跟 AI 说，或者自己运行：' : '念口播现在只支持苹果芯片的 Mac。音色可以先存好，换到那台电脑上用。'}</p>
          {engine.supported && <CopyText text="ooomni voice setup" />}
        </Card>
      )}

      {!data ? (
        !error && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label="正在读取" />
      ) : voices.length === 0 ? (
        <Card className="p-12 text-center text-sm text-muted-foreground">{owner ? `还没有${ownerName}专用的音色。录十几秒自己的声音，就能加一个。` : '还没有公用的音色。加一个，所有账号都能选。'}</Card>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {voices.map((v) => {
            const canRead = v.kind === 'clone' ? engine?.clone : engine?.preset
            return (
              <li key={v.name} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
                <div className="flex items-start gap-3">
                  <AudioLines className="mt-1 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold" title={v.name}>{v.name}</h2>
                    <p className="text-xs text-muted-foreground">{v.about}</p>
                  </div>
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" title="修改" aria-label={`修改 ${v.name}`} onClick={() => setDialog(v)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" title="删除" aria-label={`删除 ${v.name}`} onClick={() => setRemoving(removing === v.name ? '' : v.name)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {v.preview && listen(v.preview, 'AI 念的')}
                  {v.sample && listen(v.sample, '原声')}
                  {engine?.supported && v.kind === 'preset' && !canRead && <span className="text-xs text-muted-foreground">还没装自带音色的模型，跟 AI 说「装自带音色」，约 3.1 GB</span>}
                  {canRead && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={Boolean(making)}
                      onClick={async () => {
                        setMaking(v.name)
                        const d = await act({ op: 'preview', name: v.name })
                        setMaking('')
                        const url = d?.voices.find((x) => x.name === v.name)?.preview
                        if (url) play(url)
                      }}
                    >
                      {making === v.name && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {making === v.name ? '正在念，十几秒' : v.preview ? '重新试念' : '让 AI 试念一句'}
                    </Button>
                  )}
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {v.used.length ? '用在' : '还没有作品用它'}
                    {v.used.map((u) => (
                      <button key={`${u.account}/${u.post}`} type="button" onClick={() => onOpenPost(u.account, u.post)} className="cursor-pointer rounded bg-muted px-1.5 py-0.5 font-mono text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {u.post}
                      </button>
                    ))}
                  </span>
                  <OwnerSelect accounts={accounts} value={v.account} onChange={(account) => void act({ op: 'edit', name: v.name, account })} />
                </div>

                {removing === v.name && (
                  <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 px-3.5 py-2.5 text-xs">
                    <span className="min-w-0 flex-1 basis-48">
                      {v.used.length ? `${v.used.map((u) => u.post).join('、')} 还在用它，删掉后要另选一个。` : ''}删掉的会放进 voices/.trash，还能找回。
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => setRemoving('')}>不删</Button>
                    <Button size="sm" className={cn('bg-red-600 text-white')} onClick={() => { audio.current?.pause(); setRemoving(''); void act({ op: 'remove', name: v.name }) }}>删掉</Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {dialog && data && (
        <VoiceDialog
          voice={dialog === 'new' ? null : dialog}
          owner={owner || ''}
          accounts={accounts}
          presets={data.presets}
          onSave={async (body) => void (await send(body))}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
