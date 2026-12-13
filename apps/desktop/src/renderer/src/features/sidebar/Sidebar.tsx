import { useMemo, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Settings2 } from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
import type { UpdaterState } from '@shared/updater'
import { Button } from '@/components/ui/button'
import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarProvider
} from '@/components/ui/sidebar'
import { PluginLauncher } from '@/features/plugins/PluginLauncher'
import { SidebarProjects } from './SidebarProjects'
import { SidebarStatus } from './SidebarStatus'
import { UpdateButton } from './UpdateButton'
import { groupSessions } from './sidebar-groups'

export function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onRenameSession,
  onForkSession,
  onRemoveSession,
  onArchiveSession,
  onRemoveProject,
  onNewSession,
  onSessionDetails,
  onExportSession,
  onCopyLastReply,
  pluginsActive,
  onOpenPlugins,
  updateState,
  onUpdateClick,
  onSettings
}: {
  sessions: SessionSummary[]
  activeSessionId: string | null
  onSelectSession: (session: SessionSummary) => void
  onRenameSession: (session: SessionSummary) => void
  onForkSession: (session: SessionSummary) => void
  onRemoveSession: (session: SessionSummary) => void
  onArchiveSession: (session: SessionSummary) => void
  onRemoveProject: (cwd: string) => void
  onNewSession: (cwd: string) => void
  onSessionDetails: (session: SessionSummary) => void
  onExportSession: (session: SessionSummary) => void
  onCopyLastReply: (session: SessionSummary) => void
  pluginsActive: boolean
  onOpenPlugins: () => void
  updateState: UpdaterState
  onUpdateClick: () => void
  onSettings: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const rootLabel = t('shell.root')
  const groups = useMemo(() => groupSessions(sessions, rootLabel), [sessions, rootLabel])
  const newSessionCwd =
    sessions.find((session) => session.id === activeSessionId)?.cwd ?? sessions[0]?.cwd ?? ''

  return (
    <SidebarProvider
      style={{ '--sidebar-width': '100%' } as CSSProperties}
      className="h-full min-h-0 w-full shrink-0"
    >
      <SidebarRoot
        collapsible="none"
        role="complementary"
        aria-label={t('shell.sidebar.label')}
        className="h-full w-full bg-transparent text-sidebar-foreground"
      >
        <SidebarHeader className="gap-1 px-2 pt-2 pb-1">
          <Button
            variant="ghost"
            className="h-9 w-full justify-start gap-2 rounded-[10px] border-0 px-2 text-xs font-normal text-muted-foreground hover:bg-state-hover hover:text-foreground"
            onClick={() => onNewSession(newSessionCwd)}
          >
            <span className="flex size-5 shrink-0 items-center justify-center">
              <Plus className="size-4" strokeWidth={1.6} />
            </span>
            <span className="truncate">{t('shell.newSession')}</span>
          </Button>
          <PluginLauncher active={pluginsActive} onOpen={onOpenPlugins} />
          <div className="mt-1 flex h-6 items-center px-2 text-[10px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
            {t('shell.sidebar.projects')}
          </div>
        </SidebarHeader>

        <SidebarContent className="min-h-0 w-full min-w-0 max-w-full overflow-hidden px-2 pb-2">
          <div className="h-full w-full min-w-0 overflow-x-hidden overflow-y-auto">
            <SidebarProjects
              groups={groups}
              activeSessionId={activeSessionId}
              onSelectSession={onSelectSession}
              onRenameSession={onRenameSession}
              onForkSession={onForkSession}
              onRemoveSession={onRemoveSession}
              onArchiveSession={onArchiveSession}
              onRemoveProject={onRemoveProject}
              onNewSession={onNewSession}
              onSessionDetails={onSessionDetails}
              onExportSession={onExportSession}
              onCopyLastReply={onCopyLastReply}
            />
          </div>
        </SidebarContent>

        <SidebarFooter className="gap-1 border-t border-[var(--divider)] px-2 py-2">
          <SidebarStatus updateState={updateState} />
          <SidebarMenu>
            <SidebarMenuItem className="flex items-center gap-1">
              <SidebarMenuButton
                onClick={onSettings}
                aria-label={t('shell.settings')}
                className="h-9 flex-1 justify-start gap-2 rounded-[10px] border-0 px-2 text-xs font-normal text-muted-foreground hover:bg-state-hover hover:text-foreground"
              >
                <span className="flex size-5 shrink-0 items-center justify-center">
                  <Settings2 className="size-4" strokeWidth={1.6} />
                </span>
                <span className="truncate">{t('shell.settings')}</span>
              </SidebarMenuButton>
              <UpdateButton state={updateState} onClick={onUpdateClick} />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </SidebarRoot>
    </SidebarProvider>
  )
}
