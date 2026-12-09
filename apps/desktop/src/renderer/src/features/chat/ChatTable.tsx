import { useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import {
  TableCopyDropdown,
  TableDownloadButton,
  type ExtraProps
} from 'streamdown'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { cn } from 'cn'
import { Hint } from '@/features/hints/Hint'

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
            <Hint label={t('chat.table.view')}>
              <button
                type="button"
                className="cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                aria-label={t('chat.table.view')}
                onClick={() => setOpen(true)}
              >
                <TableExpandIcon />
              </button>
            </Hint>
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
          <div className="min-h-0 flex-1 overflow-auto p-4 select-text">
            <table className="w-full border-collapse border border-border text-sm">
              {children}
            </table>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

// Same 16px filled icon set Streamdown uses for the table copy/download controls.
function TableExpandIcon(): React.JSX.Element {
  return (
    <svg
      aria-hidden="true"
      height={14}
      width={14}
      viewBox="0 0 16 16"
      strokeLinejoin="round"
    >
      <path
        clipRule="evenodd"
        d="M1 5.25V6H2.5V5.25V2.5H5.25H6V1H5.25H2C1.44772 1 1 1.44772 1 2V5.25ZM5.25 14.9994H6V13.4994H5.25H2.5V10.7494V9.99939H1V10.7494V13.9994C1 14.5517 1.44772 14.9994 2 14.9994H5.25ZM15 10V10.75V14C15 14.5523 14.5523 15 14 15H10.75H10V13.5H10.75H13.5V10.75V10H15ZM10.75 1H10V2.5H10.75H13.5V5.25V6H15V5.25V2C15 1.44772 14.5523 1 14 1H10.75Z"
        fill="currentColor"
        fillRule="evenodd"
      />
    </svg>
  )
}
