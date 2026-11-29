import { FileText, Folder, Loader2 } from 'lucide-react'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

export function FilesWorkspaceEmpty(): React.JSX.Element {
  return (
    <Empty className="h-full border-0">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileText />
        </EmptyMedia>
        <EmptyTitle className="text-sm">还没有 workspace</EmptyTitle>
        <EmptyDescription className="text-xs">
          先选择一个会话，Files 会使用该会话的 workspace。
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function FilesEditorEmpty({ opening = false }: { opening?: boolean }): React.JSX.Element {
  return (
    <Empty className="min-h-0 flex-1 gap-[9px] border-0 p-6">
      <EmptyHeader className="gap-[9px]">
        <EmptyMedia className="size-[42px] [&_svg]:size-[34px]">
          {opening ? <Loader2 className="animate-spin" /> : <Folder />}
        </EmptyMedia>
        <EmptyTitle className="text-[15px] font-normal">{opening ? '打开文件…' : '打开文件'}</EmptyTitle>
        <EmptyDescription className="text-xs">
          {opening ? '正在读取 workspace 文件。' : '请从目录树中选择文件'}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
