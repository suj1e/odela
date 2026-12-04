import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Archive,
  Bot,
  ChevronRight,
  Folder,
  LoaderCircle,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
import type { UpdaterState } from '@shared/updater'
import { cn } from 'cn'
import { Badge } from '@/components/ui/badge'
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
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider
} from '@/components/ui/sidebar'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Hint } from '@/features/hints/Hint'
import { NotificationCenter } from '@/features/notifications/NotificationCenter'
import { PluginLauncher } from '@/features/plugins/PluginLauncher'
import { HarnessMark } from '@/features/harness/HarnessMark'
import { SidebarStatus } from './SidebarStatus'
import { UpdateButton } from './UpdateButton'

type SidebarTab = 'agents' | 'projects'

type SessionGroup = {
  key: string
  label: string
  dot?: string
  sessions: SessionSummary[]
}

type StatusGroup = 'working' | 'blocked' | 'done' | 'idle' | 'error'

const STATUS: Record<SessionSummary['status'], { group: StatusGroup; dot: string }> = {
  working: { group: 'working', dot: 'bg-chart-3 animate-pulse' },
  blocked: { group: 'blocked', dot: 'bg-status-blocked' },
  done: { group: 'done', dot: 'bg-chart-2' },
  idle: { group: 'idle', dot: 'bg-muted-foreground/40' },
  error: { group: 'error', dot: 'bg-destructive' }
}

const AGENT_GROUP_ORDER: StatusGroup[] = ['working', 'blocked', 'done', 'idle', 'error']

// Blocked is a real pending UI request, not a disconnected process. A session
// without a live harness stays in its own group and only hints 未连接.
function statusFor(session: SessionSummary): (typeof STATUS)[SessionSummary['status']] {
  if (session.status === 'blocked' && !session.blocked?.kind) return STATUS.idle
  return STATUS[session.status]
}

export function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onRenameSession,
  onRemoveSession,
  onArchiveSession,
  onRemoveProject,
  onNewSession,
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
  updateState: UpdaterState
  onUpdateClick: () => void
  onSettings: () => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [tab, setTab] = useState<SidebarTab>('agents')
  const [query, setQuery] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return sessions
    return sessions.filter((session) =>
      [session.title, session.cwd, session.harnessId, session.model]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(term))
    )
  }, [sessions, query])

  const rootLabel = t('shell.root')
  const groups = useMemo(() => groupSessions(visible, tab, rootLabel), [visible, tab, rootLabel])
  const projects = new Set(sessions.map((session) => session.cwd)).size
  const working = sessions.filter((session) => session.status === 'working').length
  const newSessionCwd =
    sessions.find((session) => session.id === activeSessionId)?.cwd ?? sessions[0]?.cwd ?? ''

  return (
    <>
      <SidebarProvider
        style={{ '--sidebar-width': '100%' } as CSSProperties}
        className="h-full min-h-0 w-full shrink-0"
      >
        <SidebarRoot
          collapsible="none"
          role="complementary"
          aria-label={t('shell.sidebar.label')}
          className="h-full w-full border-r border-sidebar-border bg-canvas text-sidebar-foreground"
        >
          <SidebarHeader className="gap-2 px-3 pt-3 pb-2">
            <div className="flex items-center gap-1.5">
              <Tabs
                value={tab}
                onValueChange={(value) => {
                  if (value === 'agents' || value === 'projects') setTab(value)
                }}
                className="min-w-0 shrink-0 gap-0"
              >
                <TabsList className="h-10 w-auto rounded-xl bg-sidebar-accent p-1">
                  <Hint label={t('shell.tabs.agents')}>
                    <span className="flex">
                      <TabsTrigger
                        value="agents"
                        aria-label={t('shell.tabs.agents')}
                        className="h-8 w-10 flex-none rounded-lg text-sm text-muted-foreground data-[state=active]:bg-surface data-[state=active]:text-foreground"
                      >
                        <Bot />
                      </TabsTrigger>
                    </span>
                  </Hint>
                  <Hint label={t('shell.tabs.projects')}>
                    <span className="flex">
                      <TabsTrigger
                        value="projects"
                        aria-label={t('shell.tabs.projects')}
                        className="h-8 w-10 flex-none rounded-lg text-sm text-muted-foreground data-[state=active]:bg-surface data-[state=active]:text-foreground"
                      >
                        <Folder />
                      </TabsTrigger>
                    </span>
                  </Hint>
                </TabsList>
                <TabsContent value="agents" className="sr-only">
                  {t('shell.tabs.agents')}
                </TabsContent>
                <TabsContent value="projects" className="sr-only">
                  {t('shell.tabs.projects')}
                </TabsContent>
              </Tabs>

              <Hint label={t('shell.newSession')} side="bottom">
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label={t('shell.newSession')}
                  className="ml-auto border-sidebar-border bg-surface text-foreground"
                  onClick={() => onNewSession(newSessionCwd)}
                >
                  <Plus />
                </Button>
              </Hint>
            </div>

            <PluginLauncher />

            <InputGroup className="h-8 bg-surface">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                aria-label={t('shell.search.label')}
                placeholder={t('shell.search.placeholder')}
                className="h-8 text-xs"
                onChange={(event) => setQuery(event.target.value)}
              />
            </InputGroup>
          </SidebarHeader>

          <SidebarContent className="min-h-0 w-full min-w-0 max-w-full overflow-hidden px-2 pb-2">
            <div className="h-full w-full min-w-0 overflow-x-hidden overflow-y-auto">
              <div className="flex w-full max-w-full min-w-0 flex-col gap-1 overflow-x-hidden pb-2">
                {groups.map((group) => {
                  const groupStateKey = `${tab}:${group.key}`
                  const collapsed = Boolean(collapsedGroups[groupStateKey])
                  const groupLabel =
                    tab === 'agents' ? t(`shell.status.${group.key}`) : group.label
                  return (
                  <SidebarGroup key={group.key} className="w-full min-w-0 gap-0 p-0">
                    <Collapsible
                      open={!collapsed}
                      onOpenChange={(open) => {
                        setCollapsedGroups((current) => ({ ...current, [groupStateKey]: !open }))
                      }}
                    >
                    <SidebarGroupLabel className="h-8 gap-2 px-2 text-[11px] font-semibold tracking-[0.01em] text-muted-foreground">
                      <CollapsibleTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          className="-ml-1 h-5 w-5 text-muted-foreground"
                          aria-label={
                            collapsed
                              ? t('shell.sidebar.expand', { label: groupLabel })
                              : t('shell.sidebar.collapse', { label: groupLabel })
                          }
                        >
                          <ChevronRight className={cn('transition-transform', !collapsed && 'rotate-90')} />
                        </Button>
                      </CollapsibleTrigger>
                      {tab === 'agents' ? (
                        <span
                          className={cn('size-1.5 shrink-0 rounded-full', group.dot ?? 'bg-muted-foreground/40')}
                        />
                      ) : (
                        <Folder className="shrink-0" strokeWidth={1.6} />
                      )}
                      <Hint label={tab === 'projects' ? group.key : undefined}>
                        <span className="min-w-0 flex-1 truncate">{groupLabel}</span>
                      </Hint>
                      <Badge
                        variant="secondary"
                        className="h-4 rounded px-1.5 text-[10px] font-normal text-muted-foreground tabular-nums"
                      >
                        {group.sessions.length}
                      </Badge>
                      {tab === 'projects' ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              aria-label={t('shell.sidebar.actions', { label: groupLabel })}
                              className="-mr-1 h-5 w-5 text-muted-foreground"
                            >
                              <MoreVertical />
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
                      ) : null}
                    </SidebarGroupLabel>
                    <CollapsibleContent>
                      <SidebarGroupContent className="min-w-0">
                        <SidebarMenu className="w-full min-w-0 gap-0.5">
                          {group.sessions.map((session) => (
                            <SessionRow
                              key={session.id}
                              session={session}
                              active={session.id === activeSessionId}
                              onSelect={() => onSelectSession(session)}
                              onRename={() => onRenameSession(session)}
                              onArchive={() => onArchiveSession(session)}
                              onRemove={() => onRemoveSession(session)}
                            />
                          ))}
                        </SidebarMenu>
                      </SidebarGroupContent>
                    </CollapsibleContent>
                    </Collapsible>
                  </SidebarGroup>
                  )
                })}

                {groups.length === 0 ? (
                  <Empty className="border-0 p-4 md:p-4">
                    <EmptyHeader>
                      <EmptyTitle className="text-sm">{t('shell.noMatch.title')}</EmptyTitle>
                      <EmptyDescription className="text-xs">
                        {query ? t('shell.noMatch.queryHint') : t('shell.noMatch.newHint')}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : null}
              </div>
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

    </>
  )
}

function SessionRow({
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
        <HarnessBadge harness={session.harnessId} />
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

function HarnessBadge({ harness }: { harness: SessionSummary['harnessId'] }): React.JSX.Element {
  const pi = harness === 'pi'
  return (
    <Hint label={pi ? 'Pi' : 'OMP'}>
      <span
        className="flex size-5 shrink-0 items-center justify-center"
        aria-label={pi ? 'Pi' : 'OMP'}
      >
        <HarnessMark harness={harness} className={pi ? 'size-4' : 'size-4 rounded-[3px]'} />
      </span>
    </Hint>
  )
}

function groupSessions(sessions: SessionSummary[], tab: SidebarTab, rootLabel: string): SessionGroup[] {
  if (tab === 'agents') {
    const groups = new Map<string, SessionGroup & { dot: string }>()
    for (const session of sessions) {
      const status = statusFor(session)
      const group = groups.get(status.group) ?? {
        key: status.group,
        label: status.group,
        dot: status.dot,
        sessions: []
      }
      group.sessions.push(session)
      groups.set(status.group, group)
    }
    return [...groups.values()]
      .map((group) => ({
        ...group,
        sessions: [...group.sessions].sort((a, b) => b.lastSeq - a.lastSeq)
      }))
      .sort(
        (a, b) =>
          AGENT_GROUP_ORDER.indexOf(a.key as StatusGroup) -
          AGENT_GROUP_ORDER.indexOf(b.key as StatusGroup)
      )
  }

  const groups = new Map<string, SessionGroup>()
  for (const session of sessions) {
    const key = session.cwd
    const label = projectName(session.cwd, rootLabel)
    const group = groups.get(key) ?? { key, label, sessions: [] }
    group.sessions.push(session)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label))
}

function projectName(cwd: string, rootLabel: string): string {
  const parts = cwd.split(/[\\/]+/).filter(Boolean)
  return parts.length === 0 ? rootLabel : parts.at(-1)!
}

function sessionLabel(session: SessionSummary, rootLabel: string): string {
  if (session.title) return session.title
  const project = projectName(session.cwd, rootLabel)
  return project === rootLabel
    ? `${rootLabel} · ${session.id.slice(-4)}`
    : `${project} · ${session.id.slice(-4)}`
}


