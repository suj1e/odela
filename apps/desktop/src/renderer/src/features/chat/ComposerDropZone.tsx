import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ImagePlus } from 'lucide-react'
import { cn } from 'cn'

export function ComposerDropZone({
  ref,
  className,
  onFiles,
  children
}: {
  ref?: React.Ref<HTMLDivElement>
  className?: string
  onFiles: (files: FileList) => void
  children: React.ReactNode
}): React.JSX.Element {
  const { t } = useTranslation()
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)

  function hasFiles(event: React.DragEvent): boolean {
    return Array.from(event.dataTransfer.types).includes('Files')
  }

  function leave(): void {
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setDragging(false)
  }

  return (
    <div
      ref={ref}
      className={cn('relative', className)}
      onDragEnter={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        depth.current += 1
        setDragging(true)
      }}
      onDragOver={(event) => {
        if (!hasFiles(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={(event) => {
        event.preventDefault()
        leave()
      }}
      onDrop={(event) => {
        if (!hasFiles(event) && event.dataTransfer.files.length === 0) return
        event.preventDefault()
        depth.current = 0
        setDragging(false)
        onFiles(event.dataTransfer.files)
      }}
    >
      {children}
      {dragging ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/50 bg-surface/90 text-sm text-foreground">
          <ImagePlus className="size-4" />
          {t('chat.composer.dropImage')}
        </div>
      ) : null}
    </div>
  )
}
