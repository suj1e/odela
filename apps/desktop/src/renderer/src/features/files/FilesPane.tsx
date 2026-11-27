import { useEffect, useMemo, useState } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import type { Extension } from '@codemirror/state'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { python } from '@codemirror/lang-python'
import { ChevronLeft, FileText, Folder, RefreshCw, Save } from 'lucide-react'
import type { FileEntry } from '@shared/files'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

function languageFor(path: string): Extension | null {
  const extension = path.split('.').pop()?.toLowerCase()
  if (!extension) return null
  if (['js', 'jsx', 'ts', 'tsx'].includes(extension)) {
    return javascript({ typescript: extension.startsWith('ts'), jsx: extension.endsWith('x') })
  }
  if (extension === 'json') return json()
  if (['md', 'mdx'].includes(extension)) return markdown()
  if (['py', 'pyi'].includes(extension)) return python()
  return null
}

export function FilesPane({ root }: { root: string }): React.JSX.Element {
  const [dir, setDir] = useState('')
  const [entries, setEntries] = useState<FileEntry[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [saved, setSaved] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const extensions = useMemo(() => {
    const language = selected ? languageFor(selected) : null
    return language ? [language] : []
  }, [selected])

  useEffect(() => {
    setDir('')
    setEntries([])
    setSelected(null)
    setContent('')
    setSaved('')
    setError(null)
    if (!root) return
    void load('')
  }, [root])

  async function load(path: string): Promise<void> {
    if (!root) return
    setLoading(true)
    setError(null)
    try {
      setEntries(await window.odela.files.list(root, path))
      setDir(path)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'cannot list files')
    } finally {
      setLoading(false)
    }
  }

  async function open(entry: FileEntry): Promise<void> {
    if (entry.type === 'directory') {
      await load(entry.path)
      return
    }
    try {
      const file = await window.odela.files.read(root, entry.path)
      setSelected(file.path)
      setContent(file.content)
      setSaved(file.content)
      setError(null)
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'cannot open file')
    }
  }

  async function save(): Promise<void> {
    if (!selected) return
    try {
      await window.odela.files.write(root, selected, content)
      setSaved(content)
      setError(null)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'cannot save file')
    }
  }

  const dirty = content !== saved
  const parent = dir.split('/').slice(0, -1).join('/')

  if (!root) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        先选择左侧一个会话，Files 会使用该会话的 workspace。
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border px-2">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="上级目录"
          disabled={!dir}
          onClick={() => void load(parent)}
        >
          <ChevronLeft className="size-3.5" />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="刷新" onClick={() => void load(dir)}>
          <RefreshCw className="size-3.5" />
        </Button>
        <span className="min-w-0 flex-1 truncate px-1 text-xs text-muted-foreground">
          {dir || root}
        </span>
        <Button size="sm" className="h-7 gap-1.5 px-2 text-xs" disabled={!dirty} onClick={() => void save()}>
          <Save className="size-3.5" />
          保存
        </Button>
      </div>

      {error ? (
        <div className="border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      <div className="max-h-44 shrink-0 overflow-y-auto border-b border-border p-1">
        {entries.map((entry) => (
          <button
            key={entry.path}
            type="button"
            className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => void open(entry)}
          >
            {entry.type === 'directory' ? (
              <Folder className="size-3.5 shrink-0" />
            ) : (
              <FileText className="size-3.5 shrink-0" />
            )}
            <span className="truncate">{entry.name}</span>
          </button>
        ))}
        {entries.length === 0 && !loading ? (
          <p className="px-2 py-2 text-xs text-muted-foreground">空目录</p>
        ) : null}
      </div>

      {selected ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border px-3">
            <FileText className="size-3.5 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-xs">{selected}</span>
            {dirty ? (
              <Badge variant="secondary" className="text-[10px]">
                unsaved
              </Badge>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 overflow-hidden [&_.cm-editor]:h-full [&_.cm-scroller]:overflow-auto">
            <CodeMirror
              value={content}
              height="100%"
              theme="dark"
              extensions={extensions}
              onChange={setContent}
              basicSetup={{
                lineNumbers: true,
                foldGutter: true,
                highlightActiveLine: true
              }}
            />
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center p-4 text-center text-xs text-muted-foreground">
          选择文件打开预览；保存会写回 workspace。
        </div>
      )}
    </div>
  )
}
