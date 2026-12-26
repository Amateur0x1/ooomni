import { useEffect, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { createPost, type ScheduleItem } from '@/lib/schedule'

const FIELD = 'mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** 新建一条作品：可以从灵感开始，也可以直接写标题 */
export function NewPostDialog({ accountId, ideas, onCreated, onClose }: { accountId: string; ideas: ScheduleItem[]; onCreated: (postId: string) => Promise<void> | void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [from, setFrom] = useState('')
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => ref.current?.showModal(), [])

  return (
    <dialog
      ref={ref}
      aria-label="新建作品"
      onClose={onClose}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60"
    >
      <form
        className="flex max-h-[88vh] flex-col"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          try {
            await onCreated(await createPost(accountId, { title, note, from }))
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err))
            setBusy(false)
          }
        }}
      >
        <header className="flex items-center border-b border-border px-5 py-4">
          <h2 className="flex-1 text-base font-bold">新建作品</h2>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="关闭" onClick={() => ref.current?.close()}>
            <X className="h-4 w-4" />
          </Button>
        </header>
        <div className="space-y-4 overflow-y-auto p-5 text-sm">
          {ideas.length > 0 && (
            <div>
              <p className="font-medium">从灵感开始</p>
              <Select
                label="从灵感开始"
                value={from}
                options={[{ value: '', label: '不选，直接新建' }, ...ideas.map((i) => ({ value: i.id, label: /^M\d+$/.test(i.id) ? `${i.id} ${i.title}` : i.title }))]}
                onChange={(id) => {
                  const idea = ideas.find((i) => i.id === id)
                  setFrom(id)
                  setTitle(idea?.title || '')
                  setNote(idea?.note || '')
                }}
                className="mt-1.5 w-full"
              />
            </div>
          )}
          <label className="block font-medium">
            标题
            <input autoFocus required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} className={`${FIELD} font-normal`} />
          </label>
          <label className="block font-medium">
            想怎么做
            <textarea rows={4} value={note} placeholder="可以先不写，之后让 AI 接着补" onChange={(e) => setNote(e.target.value)} className={`${FIELD} font-normal`} />
          </label>
          <p className="text-xs text-muted-foreground">
            {ideas.find((i) => i.id === from)?.date ? '日历上的日期不变。' : '也会放进「灵感与选题」，在日历里拖到哪天就排到哪天。'}
          </p>
          {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>取消</Button>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            新建
          </Button>
        </footer>
      </form>
    </dialog>
  )
}
