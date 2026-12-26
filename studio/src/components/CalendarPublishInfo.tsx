import { useState } from 'react'
import { AlertTriangle, Check, Copy } from 'lucide-react'
import { PlatformLogo } from '@/components/PlatformLogo'
import { composeBodyWithHashtags, type PlatformPublishConfig, type PostPublishConfig } from '@/lib/publishConfig'
import type { PublishPlatform } from '@/lib/xhsExtensionBridge'
import { cn } from '@/lib/utils'

const PLATFORMS: { id: 'xhs' | 'douyin'; name: string; titleMax: number }[] = [
  { id: 'xhs', name: '小红书', titleMax: 20 },
  { id: 'douyin', name: '抖音', titleMax: 30 },
]
const VISIBILITY = { public: '公开', friends: '好友可见', private: '仅自己可见' }

/** What still has to be filled in before this platform can be sent. */
export function missingFields(platform: PublishPlatform, cfg?: PlatformPublishConfig): string[] {
  if (!cfg) return ['配置']
  const max = PLATFORMS.find((p) => p.id === platform)?.titleMax ?? 64
  return [
    cfg.mode === 'video' && !cfg.videoUrl && '视频',
    !cfg.coverUrl && '封面',
    platform === 'douyin' && !cfg.coverUrlLandscape && '横版封面',
    !cfg.title.trim() && '标题',
    cfg.title.length > max && '标题超长',
    !cfg.body.trim() && '正文',
    !cfg.hashtags.length && '话题',
  ].filter((x): x is string => Boolean(x))
}

/** One line per platform for a calendar cell. */
export function PublishBadges({ config, only }: { config: PostPublishConfig; only: PublishPlatform[] }) {
  return (
    <span className="flex flex-col gap-0.5 text-[10px] leading-4">
      {PLATFORMS.filter((p) => only.includes(p.id)).map((p) => {
        const missing = missingFields(p.id, config[p.id])
        return (
          <span
            key={p.id}
            title={missing.length ? `${p.name}还缺：${missing.join('、')}` : `${p.name}配置齐了`}
            className={cn(
              'inline-flex items-center gap-0.5 whitespace-nowrap',
              missing.length ? 'text-amber-500' : 'text-emerald-500',
            )}
          >
            <PlatformLogo platform={p.id} label className="mr-0.5 h-3.5 w-3.5" />
            {missing.length ? `缺${missing.length}项` : <Check className="h-3 w-3" />}
          </span>
        )
      })}
    </span>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </div>
  )
}

function PlatformCard({ platform, cfg, published }: { platform: (typeof PLATFORMS)[number]; cfg: PlatformPublishConfig; published: boolean }) {
  const [copied, setCopied] = useState(false)
  const missing = missingFields(platform.id, cfg)
  const none = <span className="text-amber-500">还没选</span>
  const covers = [
    { url: cfg.coverUrl, label: '竖版封面', box: 'aspect-[3/4] w-24' },
    ...(platform.id === 'douyin' ? [{ url: cfg.coverUrlLandscape, label: '横版封面', box: 'aspect-[4/3] w-32' }] : []),
  ]
  return (
    <section aria-label={`${platform.name}配置`} className="min-w-0 space-y-3 rounded-xl border border-border bg-background p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold"><PlatformLogo platform={platform.id} />{platform.name}</h3>
        <span className={cn('inline-flex items-center gap-1', missing.length ? 'text-amber-500' : 'text-emerald-500')}>
          {missing.length ? <AlertTriangle className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
          {missing.length ? `缺${missing.join('、')}` : '齐了'}
        </span>
      </div>
      <div className="flex items-end gap-2">
        {covers.map((c) => (
          <figure key={c.label} className="space-y-1">
            {c.url ? (
              <a href={c.url} target="_blank" rel="noreferrer" title="看大图">
                <img src={c.url} alt={c.label} loading="lazy" className={cn('rounded-lg border border-border object-cover', c.box)} />
              </a>
            ) : (
              <div className={cn('flex items-center justify-center rounded-lg border border-dashed border-amber-500/50 text-amber-500', c.box)}>
                还没选
              </div>
            )}
            <figcaption className="text-[10px] text-muted-foreground">{c.label}</figcaption>
          </figure>
        ))}
      </div>
      <dl className="space-y-2 leading-relaxed">
        <Row label="视频">
          {cfg.mode === 'image' ? (
            '图文'
          ) : cfg.videoUrl ? (
            <a href={cfg.videoUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-primary">
              {decodeURIComponent(cfg.videoUrl.split('/').pop() || '')}
            </a>
          ) : (
            none
          )}
        </Row>
        <Row label="标题">
          <span className="font-semibold">{cfg.title || '—'}</span>{' '}
          <span className={cfg.title.length > platform.titleMax ? 'text-red-500' : 'text-muted-foreground'}>
            {cfg.title.length}/{platform.titleMax}
          </span>
        </Row>
        <Row label="正文">
          <div className="max-h-64 overflow-y-auto whitespace-pre-line">{cfg.body || '—'}</div>
        </Row>
        <Row label="话题">{cfg.hashtags.length ? cfg.hashtags.map((t) => `#${t}`).join(' ') : '—'}</Row>
        {!published && (
          <Row label="定时">{cfg.scheduleEnabled ? cfg.scheduleTime : '没开，到时间要手动发'}</Row>
        )}
        <Row label="权限">
          {VISIBILITY[cfg.visibility]}
          {platform.id === 'xhs'
            ? `，${cfg.originalClaim ? '声明原创' : '未声明原创'}，${cfg.allowCopy === false ? '不允许' : '允许'}复制`
            : `，${cfg.allowSave === false ? '不允许' : '允许'}保存`}
        </Row>
      </dl>
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(`${cfg.title}\n\n${composeBodyWithHashtags(cfg.body, cfg.hashtags)}`)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
        className="inline-flex cursor-pointer items-center gap-1 text-muted-foreground hover:text-primary"
      >
        <Copy className="h-3 w-3" />
        {copied ? '已复制' : '复制文案'}
      </button>
    </section>
  )
}

export function PublishInfo({ config }: { config: PostPublishConfig }) {
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      {PLATFORMS.map((p) => (
        <PlatformCard key={p.id} platform={p} cfg={config[p.id]} published={config.status === 'published'} />
      ))}
    </div>
  )
}
