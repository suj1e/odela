import { useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { FileText, Loader2 } from 'lucide-react'
import { cn } from 'cn'
import type { FileMetadata, GitChangeKind } from '@shared/files'
import { Badge } from '@/components/ui/badge'
import { formatSize, languageFor } from './file-language'
import { gitBadge } from './git-display'

interface FileEditorProps {
  path: string | null
  content: string
  dirty: boolean
  meta: FileMetadata | null
  changeKind: GitChangeKind | null
  opening: boolean
  onChange: (value: string) => void
}

export function FileEditor({
  path,
  content,
  dirty,
  meta,
  changeKind,
  opening,
  onChange
}: FileEditorProps): React.JSX.Element {
  const extensions = useMemo(() => {
    const language = path ? languageFor(path) : null
    return language ? [language] : []
  }, [path])

  if (!path) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-xs text-muted-foreground">
        {opening ? <Loader2 className="size-4 animate-spin" /> : null}
        {opening ? '打开文件…' : '选择文件打开预览；⌘/Ctrl+S 保存会写回 workspace。'}
      </div>
    )
  }

  const badge = changeKind ? gitBadge(changeKind) : null

  return (
    <>
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border px-3">
        <FileText className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-xs">{path}</span>
        {meta ? (
          <span className="shrink-0 text-[10px] text-muted-foreground">
            {formatSize(meta.size)}
          </span>
        ) : null}
        {badge ? (
          <span
            className={cn('shrink-0 font-mono text-[10px] font-semibold', badge.tone)}
            title={badge.label}
          >
            {badge.letter}
          </span>
        ) : null}
        {dirty ? (
          <Badge variant="secondary" className="text-[10px]">
            未保存
          </Badge>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden [&_.cm-editor]:h-full [&_.cm-scroller]:overflow-auto">
        <CodeMirror
          value={content}
          height="100%"
          theme="dark"
          extensions={extensions}
          onChange={onChange}
          basicSetup={{
            lineNumbers: true,
            foldGutter: true,
            highlightActiveLine: true
          }}
        />
      </div>
    </>
  )
}
