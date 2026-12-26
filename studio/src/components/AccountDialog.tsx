import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ImageUp, Loader2, X } from 'lucide-react'
import type { HomeAccount } from '@/components/AccountHome'
import { AccountAvatar } from '@/components/AppSidebar'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import type { AccountAnalytics } from '@/lib/analytics'
import { assetFolderLabel, PLATFORMS } from '@/lib/platformAssets'

async function post(url: string, body: BodyInit) {
  const res = await fetch(url, { method: 'POST', body })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
}

/** 居中裁成方形，最大 512 */
async function squareImage(file: File): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => {
    throw new Error('这个文件打不开，换一张 PNG、JPG 或 WebP')
  })
  const side = Math.min(img.width, img.height)
  const size = Math.min(512, side)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  canvas.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('图片处理失败'))), 'image/png'))
}

const FIELDS = [
  { key: 'bio', label: '一句话介绍', hint: '比如：把菜谱变成看得懂的步骤', rows: 2 },
  { key: 'positioning', label: '定位', hint: '这个号做什么内容，和别的号有什么不同', rows: 3 },
  { key: 'audience', label: '给谁看', hint: '比如：刚开始学做饭的上班族', rows: 2 },
] as const

export function AccountDialog({
  account,
  projects,
  bindings,
  onSaved,
  onClose,
}: {
  account: HomeAccount
  projects: { id: string; name: string }[]
  bindings: AccountAnalytics['bindings']
  onSaved: () => Promise<unknown>
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [form, setForm] = useState({ name: account.name, project: account.project.id, ...account.profile })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const withAvatar = PLATFORMS.filter((p) => bindings[p]?.avatarUrl)

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])

  const run = async (work: () => Promise<void>, close = false) => {
    setBusy(true)
    setError('')
    try {
      await work()
      await onSaved()
      if (close) ref.current?.close()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const save = (e: FormEvent) => {
    e.preventDefault()
    run(() => post('/api/account', JSON.stringify({ projectId: account.id, ...form })), true)
  }
  const field = 'mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <dialog
      ref={ref}
      aria-label="编辑账号资料"
      onClose={onClose}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60"
    >
      <form onSubmit={save} className="flex max-h-[88vh] flex-col">
        <header className="flex items-center border-b border-border px-5 py-4">
          <h2 className="flex-1 text-base font-bold">账号资料</h2>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="关闭" onClick={() => ref.current?.close()}>
            <X className="h-4 w-4" />
          </Button>
        </header>

        <div className="space-y-5 overflow-y-auto p-5">
          <div className="flex flex-wrap items-center gap-4">
            <AccountAvatar account={account} className="h-20 w-20 rounded-2xl text-2xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border border-border px-3 text-xs font-medium hover:bg-accent focus-within:ring-2 focus-within:ring-ring">
                  <ImageUp className="h-3.5 w-3.5" />
                  上传头像
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) run(async () => post(`/api/account/avatar?projectId=${encodeURIComponent(account.id)}`, await squareImage(file)))
                    }}
                  />
                </label>
                {withAvatar.map((p) => (
                  <Button
                    key={p}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => run(() => post('/api/account/avatar-from', JSON.stringify({ projectId: account.id, platform: p })))}
                  >
                    <img src={bindings[p]!.avatarUrl} alt="" referrerPolicy="no-referrer" className="h-4 w-4 rounded-full object-cover" />
                    用{assetFolderLabel(p)}的
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {withAvatar.length ? '换头像马上生效，旧的会留在账号文件夹里。' : '绑定平台后，可以直接用平台上的头像。'}
              </p>
            </div>
          </div>

          <label className="block text-sm font-medium">
            名字
            <input required maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
          </label>
          {FIELDS.map((f) => (
            <label key={f.key} className="block text-sm font-medium">
              {f.label}
              <textarea rows={f.rows} placeholder={f.hint} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className={field} />
            </label>
          ))}
          <label className="block text-sm font-medium">
            属于哪个项目
            <Select
              label="属于哪个项目"
              value={form.project}
              options={projects.map((p) => ({ value: p.id, label: p.name }))}
              onChange={(project) => setForm({ ...form, project })}
              className="mt-1 w-full font-normal"
            />
          </label>
        </div>

        <footer className="flex items-center gap-3 border-t border-border px-5 py-3">
          <p role="status" className="min-w-0 flex-1 text-xs text-primary">{error}</p>
          <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>取消</Button>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            保存
          </Button>
        </footer>
      </form>
    </dialog>
  )
}
