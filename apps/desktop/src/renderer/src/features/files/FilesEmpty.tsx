import { useTranslation } from 'react-i18next'
import { FileText, Folder, Loader2 } from 'lucide-react'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

export function FilesWorkspaceEmpty(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Empty className="h-full border-0">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileText />
        </EmptyMedia>
        <EmptyTitle className="text-sm">{t('panes.files.noWorkspaceTitle')}</EmptyTitle>
        <EmptyDescription className="text-xs">
          {t('panes.files.noWorkspaceDescription')}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function FilesEditorEmpty({ opening = false }: { opening?: boolean }): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Empty className="min-h-0 flex-1 gap-[9px] border-0 p-6">
      <EmptyHeader className="gap-[9px]">
        <EmptyMedia className="size-[42px] [&_svg]:size-[34px]">
          {opening ? <Loader2 className="animate-spin" /> : <Folder />}
        </EmptyMedia>
        <EmptyTitle className="text-[15px] font-normal">
          {opening ? t('panes.files.openingFile') : t('panes.files.openFile')}
        </EmptyTitle>
        <EmptyDescription className="text-xs">
          {opening
            ? t('panes.files.readingWorkspace')
            : t('panes.files.selectFile')}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
