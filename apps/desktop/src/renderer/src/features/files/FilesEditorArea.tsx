import { lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileImage, FileMetadata, GitChangeKind } from '@shared/files'
import { FilesEditorEmpty } from './FilesEmpty'
import { FileImagePreview } from './FileImagePreview'
import { FileImageSurface } from './FileImageSurface'
import { FilePreview } from './FilePreview'
import { PreviewErrorBoundary } from './PreviewErrorBoundary'
import type { FileViewMode, PreviewKind } from './file-preview'

const FileEditor = lazy(() =>
  import('./FileEditor').then((module) => ({ default: module.FileEditor }))
)

interface FilesEditorAreaProps {
  path: string | null
  content: string
  dirty: boolean
  savedNotice: boolean
  meta: FileMetadata | null
  image: FileImage | null
  previewKind: PreviewKind | null
  viewMode: FileViewMode
  root: string
  onOpenFile: (path: string) => void
  onOpenExternal: (url: string) => void
  changeKind: GitChangeKind | null
  opening: boolean
  onChange: (value: string) => void
}

export function FilesEditorArea({
  path,
  content,
  dirty,
  savedNotice,
  meta,
  image,
  previewKind,
  viewMode,
  root,
  onOpenFile,
  onOpenExternal,
  changeKind,
  opening,
  onChange
}: FilesEditorAreaProps): React.JSX.Element {
  const { t } = useTranslation()
  if (!path) return <FilesEditorEmpty opening={opening} />
  if (image && !previewKind) return <FileImagePreview image={image} meta={meta} />

  const isPreview = previewKind !== null && viewMode === 'preview'
  const svgImage: FileImage | null =
    previewKind === 'svg'
      ? {
          path,
          mime: 'image/svg+xml',
          dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`
        }
      : null
  const preview =
    isPreview && previewKind !== null ? (
      previewKind === 'svg' ? (
        <FileImageSurface image={svgImage!} />
      ) : (
        <PreviewErrorBoundary>
          <FilePreview
            root={root}
            path={path}
            kind={previewKind}
            content={content}
            onOpenFile={onOpenFile}
            onOpenExternal={onOpenExternal}
          />
        </PreviewErrorBoundary>
      )
    ) : undefined

  return (
    <Suspense
      fallback={
        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
          {t('panes.files.loadingEditor')}
        </div>
      }
    >
      <FileEditor
        key={path}
        path={path}
        content={content}
        dirty={dirty}
        savedNotice={savedNotice}
        meta={meta}
        changeKind={changeKind}
        preview={preview}
        showUndo={!isPreview}
        onChange={onChange}
      />
    </Suspense>
  )
}
