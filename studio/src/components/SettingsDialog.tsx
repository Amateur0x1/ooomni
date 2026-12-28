import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { CopyText } from '@/components/CopyText'
import { Button } from '@/components/ui/button'
import type { VoiceLibrary } from '@/components/VoicesPage'
import { cn } from '@/lib/utils'

/** 设置。和命令行的 ooomni config 是同一份 */
export function SettingsDialog({ onChanged, onClose }: { onChanged: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [engine, setEngine] = useState<VoiceLibrary['engine'] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const send = async (init?: RequestInit) => {
    try {
      const r = await fetch('/api/voices', { cache: 'no-store', ...init })
      const d = await r.json().catch(() => ({}))
      if (!r.ok || typeof d.engine?.on !== 'boolean') throw new Error(d.error || '后台没有这个功能，请重启 Studio 再试')
      setEngine(d.engine)
      setError('')
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }
  useEffect(() => {
    ref.current?.showModal()
    void send()
  }, [])

  const on = Boolean(engine?.on)
  return (
    <dialog ref={ref} aria-label="设置" onClose={onClose} onClick={(e) => e.target === e.currentTarget && ref.current?.close()} className="m-auto w-[min(28rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60">
      <header className="flex items-center border-b border-border px-5 py-4">
        <h2 className="flex-1 text-base font-bold">设置</h2>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="关闭" onClick={() => ref.current?.close()}><X className="h-4 w-4" /></Button>
      </header>
      <div className="space-y-3 p-5">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <p id="ai-voice" className="text-sm font-medium">AI 配音</p>
            <p id="ai-voice-about" className="mt-1 text-xs text-muted-foreground">让 AI 用你的声音念口播。关掉后，口播只留写稿和自己录音；做好的声音、音色和模型都还在。</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby="ai-voice"
            aria-describedby="ai-voice-about"
            disabled={!engine || busy}
            onClick={async () => {
              setBusy(true)
              if (await send({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'ai', on: !on }) })) onChanged()
              setBusy(false)
            }}
            className={cn('relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', on ? 'bg-primary' : 'bg-muted-foreground/40')}
          >
            <span className={cn('absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform', on && 'translate-x-5')} />
          </button>
        </div>
        {on && engine && !engine.clone && (
          <div className="space-y-2 text-xs text-muted-foreground">
            <p>{engine.supported ? '这台电脑还没装模型，要下载约 3.1 GB。跟 AI 说，或者自己运行：' : '念口播现在只支持苹果芯片的 Mac，这台电脑用不了。'}</p>
            {engine.supported && <CopyText text="ooomni voice setup" />}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </dialog>
  )
}
