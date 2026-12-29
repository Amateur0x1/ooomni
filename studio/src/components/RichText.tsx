import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import { Markdown } from '@tiptap/markdown'
import {
  Bold,
  Code,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** 基于 Tiptap (ProseMirror) 的所见即所得 Markdown 编辑器。 */
export function RichText({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string
  onChange: (markdown: string) => void
  placeholder: string
  autoFocus?: boolean
}) {
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [, setTick] = useState(0)
  const lastEmitted = useRef<string>(value)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
        },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder }),
      Markdown.configure({
        markedOptions: { gfm: true, breaks: true },
      }),
    ],
    content: value,
    contentType: 'markdown',
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: {
        class: 'rich tiptap min-h-[55vh] p-5 focus:outline-none',
        'aria-label': '内容',
        'data-doc-preview': 'true',
        spellcheck: 'false',
      },
    },
    onUpdate({ editor: ed }) {
      const md = ed.getMarkdown()
      lastEmitted.current = md
      onChangeRef.current(md)
    },
    onSelectionUpdate() {
      setTick((n) => (n + 1) % 10000)
    },
    onTransaction() {
      setTick((n) => (n + 1) % 10000)
    },
  })

  // 外部更新（如 AI 修改了文件）时同步进编辑器
  useEffect(() => {
    if (!editor) return
    if (value === lastEmitted.current) return
    const currentMd = editor.getMarkdown()
    if (value === currentMd) {
      lastEmitted.current = value
      return
    }
    lastEmitted.current = value
    editor.commands.setContent(value, { emitUpdate: false, contentType: 'markdown' })
  }, [editor, value])

  if (!editor) return null

  const toolBtn = (
    active: boolean,
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    disabled = false,
  ) => (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => {
        e.preventDefault()
        if (!disabled) onClick()
      }}
      className={cn(
        'inline-flex h-7 w-7 items-center justify-center rounded-md text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        disabled
          ? 'cursor-not-allowed opacity-35'
          : 'cursor-pointer',
        active
          ? 'bg-primary/15 text-primary'
          : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
      )}
    >
      {icon}
    </button>
  )

  const openLinkBar = () => {
    const prev = String(editor.getAttributes('link')?.href || '')
    setLinkUrl(prev)
    setLinkOpen((v) => !v)
  }

  const applyLink = () => {
    const trimmed = linkUrl.trim()
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
    } else {
      const href = /^(https?:\/\/|mailto:|\/)/i.test(trimmed) ? trimmed : `https://${trimmed}`
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
    }
    setLinkOpen(false)
  }

  return (
    <div className="flex flex-col">
      <div
        role="toolbar"
        aria-label="格式工具栏"
        className="flex flex-wrap items-center gap-0.5 border-b border-border/60 bg-muted/15 px-3 py-1.5"
      >
        {toolBtn(editor.isActive('heading', { level: 1 }), '一级标题', <Heading1 className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleHeading({ level: 1 }).run(),
        )}
        {toolBtn(editor.isActive('heading', { level: 2 }), '二级标题', <Heading2 className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleHeading({ level: 2 }).run(),
        )}
        {toolBtn(editor.isActive('heading', { level: 3 }), '三级标题', <Heading3 className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleHeading({ level: 3 }).run(),
        )}

        <span className="mx-1 h-4 w-px bg-border/70" />

        {toolBtn(editor.isActive('bold'), '加粗 (⌘B)', <Bold className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleBold().run(),
        )}
        {toolBtn(editor.isActive('italic'), '斜体 (⌘I)', <Italic className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleItalic().run(),
        )}
        {toolBtn(editor.isActive('strike'), '删除线', <Strikethrough className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleStrike().run(),
        )}
        {toolBtn(editor.isActive('code'), '行内代码', <Code className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleCode().run(),
        )}

        <span className="mx-1 h-4 w-px bg-border/70" />

        {toolBtn(editor.isActive('bulletList'), '无序列表', <List className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleBulletList().run(),
        )}
        {toolBtn(editor.isActive('orderedList'), '有序列表', <ListOrdered className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleOrderedList().run(),
        )}
        {toolBtn(editor.isActive('taskList'), '待办列表', <ListChecks className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleTaskList().run(),
        )}
        {toolBtn(editor.isActive('blockquote'), '引用', <Quote className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleBlockquote().run(),
        )}
        {toolBtn(editor.isActive('codeBlock'), '代码块', <Code2 className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().toggleCodeBlock().run(),
        )}
        {toolBtn(false, '分割线', <Minus className="h-3.5 w-3.5" />, () =>
          editor.chain().focus().setHorizontalRule().run(),
        )}
        {toolBtn(editor.isActive('link') || linkOpen, '链接', <Link2 className="h-3.5 w-3.5" />, openLinkBar)}

        <span className="mx-1 h-4 w-px bg-border/70" />

        {toolBtn(false, '撤销 (⌘Z)', <Undo2 className="h-3.5 w-3.5" />, () => editor.chain().focus().undo().run(), !editor.can().undo())}
        {toolBtn(false, '重做 (⌘⇧Z)', <Redo2 className="h-3.5 w-3.5" />, () => editor.chain().focus().redo().run(), !editor.can().redo())}
      </div>

      {linkOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            applyLink()
          }}
          className="flex items-center gap-2 border-b border-border/60 bg-muted/20 px-4 py-2"
        >
          <input
            autoFocus
            value={linkUrl}
            aria-label="链接网址"
            placeholder="粘贴网址，按回车（留空可移除链接）"
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                setLinkOpen(false)
                editor.commands.focus()
              }
            }}
            className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs focus:border-primary focus:outline-none"
          />
          <Button type="submit" size="sm">
            {linkUrl.trim() ? '确定' : '移除链接'}
          </Button>
        </form>
      )}

      <EditorContent editor={editor} />
    </div>
  )
}
