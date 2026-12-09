import { useEffect, useRef, useState } from 'react'
import { ChatDropOverlay } from './ChatDropOverlay'

/** Turns the whole chat column into the external-file drop target. */
export function ChatDropSurface({
  sessionTitle,
  cwd,
  onFiles,
  children
}: {
  sessionTitle: string
  cwd: string
  onFiles: (files: FileList | File[]) => void
  children: React.ReactNode
}): React.JSX.Element {
  const [dragging, setDragging] = useState(false)
  const [fileCount, setFileCount] = useState(0)
  const depth = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const prevent = (event: DragEvent): void => {
      if (hasFiles(event)) event.preventDefault()
    }
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', prevent)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', prevent)
    }
  }, [])

  useEffect(() => {
    if (!dragging) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      depth.current = 0
      setDragging(false)
      setFileCount(0)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dragging])

  function hide(): void {
    depth.current = 0
    setDragging(false)
    setFileCount(0)
  }

  function show(event: React.DragEvent): boolean {
    if (!hasFiles(event)) return false
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragging(true)
    setFileCount(countFiles(event))
    return true
  }

  return (
    <div
      className="chat-column relative flex min-h-0 flex-1 flex-col pb-2"
      onDragEnter={(event) => {
        if (!show(event)) return
        depth.current += 1
      }}
      onDragOver={(event) => {
        show(event)
      }}
      onDragLeave={(event) => {
        depth.current = Math.max(0, depth.current - 1)
        const next = event.relatedTarget
        if (depth.current === 0 && (!next || !event.currentTarget.contains(next as Node))) {
          hide()
        }
      }}
      onDrop={(event) => {
        if (!hasFiles(event) && !event.dataTransfer.files.length) return
        event.preventDefault()
        hide()
        if (event.dataTransfer.files.length) onFiles(event.dataTransfer.files)
      }}
    >
      {children}
      {dragging ? (
        <ChatDropOverlay
          sessionTitle={sessionTitle}
          cwd={cwd}
          fileCount={fileCount}
          onBrowse={() => inputRef.current?.click()}
          onCancel={hide}
        />
      ) : null}
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = event.target.files
          event.target.value = ''
          if (files?.length) {
            hide()
            onFiles(files)
          }
        }}
      />
    </div>
  )
}

function hasFiles(event: {
  dataTransfer: DataTransfer | null
}): boolean {
  return Boolean(event.dataTransfer && Array.from(event.dataTransfer.types).includes('Files'))
}

function countFiles(event: { dataTransfer: DataTransfer | null }): number {
  if (!event.dataTransfer) return 0
  return Array.from(event.dataTransfer.items).filter((item) => item.kind === 'file').length
}
