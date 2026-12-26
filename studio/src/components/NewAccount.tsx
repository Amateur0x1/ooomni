import { useState, type FormEvent } from 'react'
import { Loader2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

const FIELD = 'h-9 w-full rounded-lg border border-border bg-background px-3 text-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none'

/** 新建一个账号：建好文件夹，之后再去连接器里绑定各平台 */
export function NewAccount({ onCreated }: { onCreated: (id: string) => Promise<void> }) {
  const [name, setName] = useState('')
  const [id, setId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/account/new', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, name }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '没建成，再试一次')
      setName('')
      setId('')
      await onCreated(data.id)
    } catch (err) {
      setError(String((err as Error)?.message || err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="p-5">
      <form onSubmit={submit} className="space-y-3">
        <h2 className="text-sm font-semibold">新建账号</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-40 flex-1 space-y-1 text-xs text-muted-foreground">
            名字
            <input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：周末厨房" className={FIELD} />
          </label>
          <label className="min-w-40 flex-1 space-y-1 text-xs text-muted-foreground">
            英文名（用作文件夹名，以后不能改）
            <input required pattern="[A-Za-z0-9][A-Za-z0-9_\-]*" title="只能用字母、数字、- 和 _" maxLength={40} value={id} onChange={(e) => setId(e.target.value)} placeholder="例如：kitchen" className={FIELD} />
          </label>
          <Button type="submit" disabled={busy || !name.trim() || !id.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            新建
          </Button>
        </div>
        {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
      </form>
    </Card>
  )
}
