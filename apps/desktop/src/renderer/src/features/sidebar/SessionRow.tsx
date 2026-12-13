import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Archive,
  Copy,
  Download,
  GitBranch,
  Info,
  LoaderCircle,
  MoreVertical,
  Pencil,
  Trash2
} from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
import { cn } from 'cn'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { SidebarMenuAction, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar'
import { Hint } from '@/features/hints/Hint'
import { HarnessMark } from '@/features/harness/HarnessMark'
import { sessionLabel } from './sidebar-groups'

export function SessionRow({
  session,
  active,
  onSelect,
  onRename,
  onFork,
  onArchive,
  onRemove,
  onDetails,
  onExport,
  onCopyLastReply
}: {
  session: SessionSummary
  active: boolean
  onSelect: () => void
  onRename: () => void
  onFork: () => void
  onArchive: () => void
  onRemove: () => void
  onDetails: () => void
  onExport: () => void
  onCopyLastReply: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const working = session.status === 'working'
  const rowRef = useRef<HTMLLIElement>(null)
  const [lastReplyAvailable, setLastReplyAvailable] = useState<boolean | null>(null)

  function handleMenuOpen(open: boolean): void {
    if (!open) return
    setLastReplyAvailable(null)
    void window.odela.core
      .sessionQuery(session.id, 'last-assistant-text')
      .then((data) => {
        setLastReplyAvailable(typeof data.text === 'string' && data.text.trim() !== '')
      })
      .catch(() => setLastReplyAvailable(null))
  }

  useEffect(() => {
    if (active) rowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <SidebarMenuItem ref={rowRef} className="min-w-0">
      <SidebarMenuButton
        isActive={active}
        onClick={onSelect}
        aria-current={active ? 'page' : undefined}
        className="h-9 w-full min-w-0 items-center gap-2 rounded-[10px] px-2 pr-8 hover:bg-state-hover hover:text-foreground data-active:bg-state-active data-active:text-foreground data-active:hover:bg-state-active"
      >
        <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden="true">
          <HarnessMark harness={session.harnessId} className="size-4" />
        </span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[13px] leading-5 font-medium tracking-[-0.01em]',
            active && 'font-semibold'
          )}
        >
          {sessionLabel(session, t('shell.newSession'))}
        </span>
      </SidebarMenuButton>

      <DropdownMenu onOpenChange={handleMenuOpen}>
        <Hint label={working ? t('shell.session.runningActions') : t('shell.session.actions')}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuAction
              showOnHover={!working}
              aria-label={working ? t('shell.session.runningActions') : t('shell.session.actions')}
              aria-busy={working || undefined}
              className="top-1/2 right-1 size-6 -translate-y-1/2 peer-data-[size=default]/menu-button:top-1/2 peer-data-[size=default]/menu-button:-translate-y-1/2"
            >
              {working ? (
                <>
                  <LoaderCircle className="animate-spin text-[var(--brand-1)] group-hover/menu-item:hidden group-focus-within/menu-item:hidden motion-reduce:animate-none" />
                  <MoreVertical className="hidden group-hover/menu-item:block group-focus-within/menu-item:block" />
                </>
              ) : (
                <MoreVertical />
              )}
            </SidebarMenuAction>
          </DropdownMenuTrigger>
        </Hint>
        <DropdownMenuContent align="start" side="right">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={onRename}>
              <Pencil />
              {t('shell.session.rename')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onFork}>
              <GitBranch />
              {t('shell.session.fork')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onDetails}>
              <Info />
              {t('session.details.action')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onExport}>
              <Download />
              {t('session.export.action')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={lastReplyAvailable === false}
              onSelect={onCopyLastReply}
            >
              <Copy />
              {t('session.copyLastReply.action')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onArchive}>
              <Archive />
              {t('shell.session.archive')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Trash2 />
              {t('shell.session.remove')}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  )
}
