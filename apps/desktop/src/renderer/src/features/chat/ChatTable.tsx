import { useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize2 } from 'lucide-react'
import {
  TableCopyDropdown,
  TableDownloadButton,
  type ExtraProps
} from 'streamdown'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { cn } from 'cn'

export function ChatTable({
  children,
  className,
  node: _node,
  ...props
}: ComponentProps<'table'> & ExtraProps): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <>
      <div
        data-streamdown="table-wrapper"
        className="my-4 flex flex-col gap-2 rounded-lg border border-border bg-state-hover p-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate pl-1 text-xs font-medium text-muted-foreground">
            {t('chat.table.title')}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <TableCopyDropdown />
            <TableDownloadButton />
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={t('chat.table.view')}
              title={t('chat.table.view')}
              onClick={() => setOpen(true)}
            >
              <Maximize2 className="size-3.5" strokeWidth={1.5} />
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table
            data-streamdown="table"
            className={cn('w-full border-collapse border border-border', className)}
            {...props}
          >
            {children}
          </table>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[80vh] w-[min(92vw,1100px)] max-w-[min(92vw,1100px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(92vw,1100px)]">
          <DialogHeader className="shrink-0 border-b border-border px-4 py-3 text-left">
            <DialogTitle className="text-sm">{t('chat.table.title')}</DialogTitle>
            <DialogDescription className="sr-only">{t('chat.table.description')}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-auto p-4">
            <table className="w-full border-collapse border border-border text-sm">
              {children}
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
