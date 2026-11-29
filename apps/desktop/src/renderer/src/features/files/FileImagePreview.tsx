import type { FileImage, FileMetadata } from '@shared/files'
import { formatBytes } from '@/lib/format'
import { FileImageSurface } from './FileImageSurface'

interface FileImagePreviewProps {
  image: FileImage
  meta: FileMetadata | null
}

export function FileImagePreview({ image, meta }: FileImagePreviewProps): React.JSX.Element {
  return (
    <>
      <div className="flex h-[38px] flex-[0_0_38px] items-center gap-2 border-b border-border px-4 text-[11px]">
        <span className="shrink-0 text-foreground/80">图片</span>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          {meta ? (
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {formatBytes(meta.size)}
            </span>
          ) : null}
        </div>
      </div>
      <FileImageSurface image={image} />
    </>
  )
}
