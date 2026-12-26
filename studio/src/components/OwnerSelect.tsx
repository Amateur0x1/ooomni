import { Select } from '@/components/ui/select'
import { cn } from '@/lib/utils'

/** 素材或 Skill 归谁：'' 是公共的 */
export function OwnerSelect({ accounts, value, onChange, className }: { accounts: { id: string; name: string }[]; value: string; onChange: (owner: string) => void; className?: string }) {
  return (
    <Select
      label="归属"
      value={value}
      options={[{ value: '', label: '公共，所有账号都能用' }, ...accounts.map((a) => ({ value: a.id, label: `只给${a.name}` }))]}
      onChange={onChange}
      className={cn('h-8 px-2.5 text-xs', className)}
    />
  )
}
