import { useEffect, useRef, useState } from 'react'
import { Check, Copy, ExternalLink, Star, X } from 'lucide-react'
import { PlatformLogo } from '@/components/PlatformLogo'
import { Button } from '@/components/ui/button'
import { AUTHOR, issueUrl, REPO_URL, type FeedbackKind } from '@/lib/project'
import { cn } from '@/lib/utils'

const FIELD = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const KINDS: { key: FeedbackKind; label: string; hint: string }[] = [
  { key: 'bug', label: '遇到问题', hint: '点了哪里，看到了什么，本来以为会怎样' },
  { key: 'idea', label: '有个建议', hint: '想用它做什么，现在哪里不方便' },
]

export function ContactDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState<FeedbackKind>('bug')
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => ref.current?.showModal(), [])

  return (
    <dialog
      ref={ref}
      aria-label="反馈与联系"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] max-w-none overflow-hidden rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex max-h-[88vh] flex-col">
        <header className="flex items-center border-b border-border px-5 py-4">
          <h2 className="flex-1 text-base font-bold">反馈与联系</h2>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="关闭" onClick={() => ref.current?.close()}>
            <X className="h-4 w-4" />
          </Button>
        </header>

        <div className="space-y-5 overflow-y-auto p-5">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-3 rounded-xl border border-border p-3 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Star className="h-5 w-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">去 GitHub 点个 Star</span>
              <span className="block text-xs text-muted-foreground">觉得好用就点一个，让更多人看到</span>
            </span>
            <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
          </a>

          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              window.open(issueUrl(kind, title, detail), '_blank', 'noopener')
            }}
          >
            <div className="flex gap-1 rounded-xl border border-border p-1" role="group" aria-label="反馈类型">
              {KINDS.map((k) => (
                <button
                  key={k.key}
                  type="button"
                  aria-pressed={kind === k.key}
                  onClick={() => setKind(k.key)}
                  className={cn(
                    'flex-1 cursor-pointer rounded-lg py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    kind === k.key ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <input required maxLength={80} aria-label="一句话说清楚" placeholder="一句话说清楚" value={title} onChange={(e) => setTitle(e.target.value)} className={FIELD} />
            <textarea rows={3} maxLength={600} aria-label="详细说说" placeholder={KINDS.find((k) => k.key === kind)!.hint} value={detail} onChange={(e) => setDetail(e.target.value)} className={FIELD} />
            <div className="flex items-center gap-3">
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">会打开填好的 GitHub 页面，你看过再提交。内容所有人可见。</p>
              <Button type="submit" size="sm">去提交</Button>
            </div>
          </form>

          <div className="flex items-center gap-4 border-t border-border pt-5">
            <div className="min-w-0 flex-1 space-y-2">
              <p className="flex items-center gap-2">
                <img src={AUTHOR.avatar} alt="" className="h-9 w-9 rounded-full" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{AUTHOR.name}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground"><PlatformLogo platform="xhs" />小红书</span>
                </span>
              </p>
              <p className="text-xs text-muted-foreground">没有 GitHub 账号，或者想聊聊，用小红书扫码找我。</p>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(AUTHOR.xhsId)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-primary hover:underline"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? '复制好了' : `小红书号 ${AUTHOR.xhsId}`}
              </button>
            </div>
            <img src={AUTHOR.xhsQr} alt={`${AUTHOR.name}的小红书二维码`} className="h-36 w-36 shrink-0 rounded-xl bg-white" />
          </div>
        </div>
      </div>
    </dialog>
  )
}
