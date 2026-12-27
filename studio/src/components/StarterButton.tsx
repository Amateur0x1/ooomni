import { useState } from 'react'
import { Loader2, PackageOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** 素材或 Skills 还空着的时候：一键装上手包 */
export function StarterButton({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const install = async () => {
    setBusy(true)
    setNote('')
    try {
      const res = await fetch('/api/starter', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      if (!data.added.length && !data.updated.length) setNote('上手包已经装过了，没有新东西。')
      onDone()
    } catch (e) {
      setNote(e instanceof TypeError || !(e instanceof Error) ? '后台断开了，稍等一下再试' : e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-5 flex flex-col items-center gap-2">
      <Button onClick={install} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <PackageOpen />}
        {busy ? '正在下载…' : '装上手包'}
      </Button>
      <p className="text-xs">{note || '能商用的配乐和音效，加上做短片、给作品打分的 Skill。从 GitHub 下载，约 20 MB。'}</p>
    </div>
  )
}
