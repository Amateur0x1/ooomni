import { ArrowLeft, WandSparkles } from 'lucide-react'
import { FolderPath } from '@/components/FolderPath'
import { StarterButton } from '@/components/StarterButton'
import { OwnerSelect } from '@/components/OwnerSelect'
import { Markdown } from '@/components/Markdown'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'

export interface SkillItem {
  name: string
  title: string
  description: string
  type: string
  output: string[]
  platforms: string[]
  account: string // '' 是公共的
  path: string
  body: string
}

function Tags({ skill }: { skill: SkillItem }) {
  return (
    <span className="flex flex-wrap gap-1">
      {skill.type && <Badge>{skill.type}</Badge>}
      {[...skill.output, ...skill.platforms].map((t) => (
        <Badge key={t} variant="secondary">{t}</Badge>
      ))}
    </span>
  )
}

interface SkillsPageProps {
  onStarter: () => void
  skills: SkillItem[]
  accounts: { id: string; name: string }[]
  owner: string | null
  active: string | null
  onOpen: (name: string | null, owner?: string | null) => void
  onAssign: (skill: SkillItem, owner: string) => void
}

export function SkillsPage({ skills: all, accounts, owner, active, onOpen, onAssign, onStarter }: SkillsPageProps) {
  const skills = all.filter((s) => (s.account || null) === owner)
  const ownerName = accounts.find((a) => a.id === owner)?.name || owner
  const skill = skills.find((s) => s.name === active) || all.find((s) => s.name === active)
  if (skill)
    return (
      <div className="space-y-5">
        <button type="button" onClick={() => onOpen(null)} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" />
          {owner ? `${ownerName}的 Skills` : '公共 Skills'}
        </button>
        <div className="space-y-2.5">
          <h1 className="text-2xl font-bold tracking-tight">{skill.title}</h1>
          <Tags skill={skill} />
          <FolderPath path={skill.path} />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            归属
            <OwnerSelect accounts={accounts} value={skill.account || ''} onChange={(next) => onAssign(skill, next)} />
          </label>
        </div>
        <Card className="p-6">
          <Markdown source={skill.body} />
        </Card>
      </div>
    )
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{owner ? `${ownerName}的 Skills` : '公共 Skills'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{owner ? '这个账号自己的做法和风格，写给 AI 照着做。' : '所有账号都能用的做法，写给 AI 照着做。'}
          {skills[0] && `跟 AI 说一句「用 ${skills[0].name} 做一条」就行。`}</p>
      </div>
      {skills.length === 0 ? (
        <Card className="p-12 text-center text-sm text-muted-foreground">{owner
            ? `这里还没有${ownerName}自己的 Skill。打开一个公共 Skill，把「归属」改成${ownerName}，就会到这里。`
            : '还没有公共 Skill。放进内容文件夹的 skills/ 就会出现在这里。'}
          {!owner && <StarterButton onDone={onStarter} />}</Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {skills.map((s) => (
            <button
              key={s.path}
              type="button"
              onClick={() => onOpen(s.name)}
              className="flex cursor-pointer flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex items-center gap-2.5">
                <WandSparkles className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{s.title}</span>
                  <span className="block truncate font-mono text-[11px] text-muted-foreground">{s.name}</span>
                </span>
              </span>
              <span className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">{s.description}</span>
              <span className="mt-auto"><Tags skill={s} /></span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
