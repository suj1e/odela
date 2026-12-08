import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Archive, LoaderCircle, MoreVertical, Pencil, Trash2 } from 'lucide-react'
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

type StatusGroup = 'working' | 'blocked' | 'done' | 'idle' | 'error'

const STATUS: Record<SessionSummary['status'], { group: StatusGroup; dot: string }> = {
  working: { group: 'working', dot: 'bg-chart-3 animate-pulse' },
  blocked: { group: 'blocked', dot: 'bg-status-blocked' },
  done: { group: 'done', dot: 'bg-chart-2' },
  idle: { group: 'idle', dot: 'bg-muted-foreground/40' },
  error: { group: 'error', dot: 'bg-destructive' }
}

// Blocked is a real pending UI request, not a disconnected process. A session
// without a live harness stays in its own group and only hints 未连接.
function statusFor(session: SessionSummary): (typeof STATUS)[SessionSummary['status']] {
  if (session.status === 'blocked' && !session.blocked?.kind) return STATUS.idle
  return STATUS[session.status]
}

export function SessionRow({
  session,
  active,
  onSelect,
  onRename,
  onArchive,
  onRemove
}: {
  session: SessionSummary
  active: boolean
  onSelect: () => void
  onRename: () => void
  onArchive: () => void
  onRemove: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const status = statusFor(session)
  const working = session.status === 'working'
  const disconnected = session.status === 'idle' && !session.connected
  const rowRef = useRef<HTMLLIElement>(null)

  useEffect(() => {
    if (active) rowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <SidebarMenuItem ref={rowRef} className="min-w-0">
      <SidebarMenuButton
        isActive={active}
        onClick={onSelect}
        className="h-9 w-full min-w-0 items-center gap-2 rounded-xl px-2 pr-7"
      >
        <Hint label={disconnected ? t('shell.disconnected') : undefined}>
          <span
            className={cn('size-1.5 shrink-0 rounded-full', status.dot)}
            aria-label={disconnected ? t('shell.disconnected') : undefined}
          />
        </Hint>
        <Hint label="Pi">
          <span className="flex size-5 shrink-0 items-center justify-center" aria-label="Pi">
            <HarnessMark harness={session.harnessId} className="size-4" />
          </span>
        </Hint>
        <span className="min-w-0 flex-1 truncate text-[14px] leading-5 font-medium tracking-[-0.01em]">
          {sessionLabel(session, t('shell.root'))}
        </span>
      </SidebarMenuButton>

      <DropdownMenu>
        <Hint label={working ? t('shell.session.runningActions') : t('shell.session.actions')}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuAction
              aria-label={working ? t('shell.session.runningActions') : t('shell.session.actions')}
              aria-busy={working || undefined}
            >
              {working ? (
                <>
                  <LoaderCircle className="animate-spin group-hover/menu-item:hidden group-focus-within/menu-item:hidden motion-reduce:animate-none" />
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
