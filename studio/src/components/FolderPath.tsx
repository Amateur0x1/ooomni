import { useState } from 'react'
import { Check, Copy, Folder } from 'lucide-react'
import { HOME } from '@/lib/workspace'

/** 一个文件夹的完整路径，点一下复制。 */
export function FolderPath(props: { projectId: string; postId: string; folder: string } | { path: string }) {
  const [copied, setCopied] = useState(false)
  const path = 'path' in props ? props.path : `${HOME}/media/${props.projectId}/posts/${props.postId}/${props.folder}/`
  return (
    <button
      type="button"
      title="复制路径"
      onClick={async () => {
        await navigator.clipboard.writeText(path)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
      className="mt-1 inline-flex max-w-full cursor-pointer items-center gap-1.5 text-left font-mono text-[11px] text-muted-foreground hover:text-foreground"
    >
      <Folder className="h-3 w-3 shrink-0" />
      <span className="truncate">{path}</span>
      {copied ? <Check className="h-3 w-3 shrink-0 text-emerald-500" /> : <Copy className="h-3 w-3 shrink-0 opacity-60" />}
    </button>
  )
}
