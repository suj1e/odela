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
import { Hint } from '@/features/hints/Hint'
import { NotificationCenter } from '@/features/notifications/NotificationCenter'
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
  onRemoveSession,
  onArchiveSession,
  onRemoveProject,
  onNewSession,
  onSessionDetails,
  onExportSession,
  onCopyLastReply,
  updateState,
  onUpdateClick,
  onSettings
}: {
  sessions: SessionSummary[]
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
  updateState: UpdaterState
  onUpdateClick: () => void
  onSettings: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const rootLabel = t('shell.root')
  const groups = useMemo(() => groupSessions(sessions, rootLabel), [sessions, rootLabel])
  const projects = new Set(sessions.map((session) => session.cwd)).size
  const working = sessions.filter((session) => session.status === 'working').length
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
        <SidebarHeader className="gap-2 px-3 pt-3 pb-2">
          <Button
            variant="outline"
            className="h-8 w-full justify-start gap-2 bg-surface px-2 text-xs"
            onClick={() => onNewSession(newSessionCwd)}
          >
            <Plus data-icon="inline-start" />
            {t('shell.newSession')}
          </Button>
          <PluginLauncher />
        </SidebarHeader>

        <SidebarContent className="min-h-0 w-full min-w-0 max-w-full overflow-hidden px-2 pb-2">
          <div className="h-full w-full min-w-0 overflow-x-hidden overflow-y-auto">
            <SidebarProjects
              groups={groups}
              activeSessionId={activeSessionId}
              onSelectSession={onSelectSession}
              onRenameSession={onRenameSession}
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

        <SidebarFooter className="gap-1 border-t border-sidebar-border px-4 py-3">
          <SidebarStatus projects={projects} working={working} updateState={updateState} />
          <SidebarMenu>
            <SidebarMenuItem className="flex items-center gap-1">
              <Hint label={t('shell.settings')} side="top">
                <SidebarMenuButton
                  onClick={onSettings}
                  aria-label={t('shell.settings')}
                  className="h-8 w-8 flex-none justify-center gap-0 px-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
                >
                  <Settings2 strokeWidth={1.6} />
                </SidebarMenuButton>
              </Hint>
              <NotificationCenter sessions={sessions} onSelectSession={onSelectSession} />
              <div className="ml-auto">
                <UpdateButton state={updateState} onClick={onUpdateClick} />
              </div>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </SidebarRoot>
    </SidebarProvider>
  )
}
