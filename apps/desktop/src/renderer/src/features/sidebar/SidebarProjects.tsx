import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Folder, FolderOpen, MoreVertical, Plus, Trash2 } from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu
} from '@/components/ui/sidebar'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { SessionRow } from './SessionRow'
import type { ProjectGroup } from './sidebar-groups'

export function SidebarProjects({
  groups,
  activeSessionId,
  onSelectSession,
  onRenameSession,
  onRemoveSession,
  onArchiveSession,
  onRemoveProject,
  onNewSession,
  onSessionDetails,
  onExportSession,
  onCopyLastReply
}: {
  groups: ProjectGroup[]
  activeSessionId: string | null
  onSelectSession: (session: SessionSummary) => void
  onRenameSession: (session: SessionSummary) => void
  onRemoveSession: (session: SessionSummary) => void
  onArchiveSession: (session: SessionSummary) => void
  onRemoveProject: (cwd: string) => void
  onNewSession: (cwd: string) => void
  onSessionDetails: (session: SessionSummary) => void
  onExportSession: (session: SessionSummary) => void
  onCopyLastReply: (session: SessionSummary) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})

  if (groups.length === 0) {
    return (
      <Empty className="border-0 p-4 md:p-4">
        <EmptyHeader>
          <EmptyTitle className="text-sm">{t('shell.sidebar.emptyTitle')}</EmptyTitle>
          <EmptyDescription className="text-xs">
            {t('shell.sidebar.emptyDescription')}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-1 overflow-x-hidden pb-2">
      {groups.map((group) => {
        const collapsed = Boolean(collapsedGroups[group.key])
        return (
          <SidebarGroup key={group.key} className="w-full min-w-0 gap-1 p-0">
            <Collapsible
              open={!collapsed}
              onOpenChange={(open) => {
                setCollapsedGroups((current) => ({ ...current, [group.key]: !open }))
              }}
            >
              <SidebarGroupLabel className="relative h-9 gap-1 px-0 text-xs font-medium tracking-[0.01em] text-muted-foreground">
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex h-full w-full min-w-0 items-center gap-2 rounded-[10px] px-2 pr-10 text-left hover:bg-state-hover focus-visible:ring-2 focus-visible:ring-sidebar-ring/70"
                    aria-label={
                      collapsed
                        ? t('shell.sidebar.expand', { label: group.label })
                        : t('shell.sidebar.collapse', { label: group.label })
                    }
                  >
                    <span className="flex size-5 shrink-0 items-center justify-center">
                      {collapsed ? (
                        <Folder className="size-4" strokeWidth={1.6} />
                      ) : (
                        <FolderOpen className="size-4" strokeWidth={1.6} />
                      )}
                    </span>
                    <span
                      title={`${group.label} · ${group.sessions.length}`}
                      className="min-w-0 flex-1 truncate"
                    >
                      {group.label}
                    </span>
                  </button>
                </CollapsibleTrigger>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={t('shell.sidebar.actions', { label: group.label })}
                      className="absolute top-1.5 right-1 h-6 w-6 text-muted-foreground"
                    >
                      <MoreVertical className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="right">
                    <DropdownMenuGroup>
                      <DropdownMenuItem onSelect={() => onNewSession(group.key)}>
                        <Plus />
                        {t('shell.addSession')}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => onRemoveProject(group.key)}
                      >
                        <Trash2 />
                        {t('shell.removeFolder')}
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </SidebarGroupLabel>
              <CollapsibleContent className="pt-1">
                <SidebarGroupContent className="min-w-0">
                  <SidebarMenu className="w-full min-w-0 gap-1">
                    {group.sessions.map((session) => (
                      <SessionRow
                        key={session.id}
                        session={session}
                        active={session.id === activeSessionId}
                        onSelect={() => onSelectSession(session)}
                        onRename={() => onRenameSession(session)}
                        onArchive={() => onArchiveSession(session)}
                        onRemove={() => onRemoveSession(session)}
                        onDetails={() => onSessionDetails(session)}
                        onExport={() => onExportSession(session)}
                        onCopyLastReply={() => onCopyLastReply(session)}
                      />
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </Collapsible>
          </SidebarGroup>
        )
      })}
    </div>
  )
}
