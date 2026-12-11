import type { FileImage } from '@shared/files'

interface FileImageSurfaceProps {
  image: FileImage
}

export function FileImageSurface({ image }: FileImageSurfaceProps): React.JSX.Element {
  const name = image.path.split('/').filter(Boolean).pop() ?? image.path
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto surface-sunken p-6">
      <img
        src={image.dataUrl}
        alt={name}
        className="max-h-full max-w-full object-contain"
      />
    </div>
  )
}
