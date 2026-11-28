import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  Archive,
  ChevronRight,
  Folder,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { HarnessMark } from './HarnessMark'

type SidebarTab = 'agents' | 'projects'

type SessionGroup = {
  key: string
  label: string
  dot?: string
  sessions: SessionSummary[]
}

const STATUS: Record<
  SessionSummary['status'],
  { group: 'Working' | 'Idle' | 'Failed' | 'Disconnected'; label: string; dot: string }
> = {
  running: { group: 'Working', label: 'working', dot: 'bg-chart-3 animate-pulse' },
  idle: { group: 'Idle', label: 'idle', dot: 'bg-chart-2' },
  failed: { group: 'Failed', label: 'failed', dot: 'bg-destructive' },
  disconnected: { group: 'Disconnected', label: 'disconnected', dot: 'bg-destructive' }
}

const AGENT_GROUP_ORDER = ['Working', 'Idle', 'Failed', 'Disconnected'] as const
const GROUP_DOT: Record<(typeof AGENT_GROUP_ORDER)[number], string> = {
  Working: 'bg-chart-3 animate-pulse',
  Idle: 'bg-muted-foreground/40',
  Failed: 'bg-destructive',
  Disconnected: 'bg-destructive'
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
  onSettings: () => void
}): React.JSX.Element {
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

  const groups = useMemo(() => groupSessions(visible, tab), [visible, tab])
  const projects = new Set(sessions.map((session) => session.cwd)).size
  const running = sessions.filter((session) => session.status === 'running').length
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
          aria-label="侧边栏"
          className="h-full w-full border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
        >
          <SidebarHeader className="gap-2 px-3 pt-3 pb-2">
            <div className="flex items-center gap-1.5">
              <Tabs
                value={tab}
                onValueChange={(value) => {
                  if (value === 'agents' || value === 'projects') setTab(value)
                }}
                className="min-w-0 flex-1 gap-0"
              >
                <TabsList className="h-10 w-full rounded-xl bg-sidebar-accent p-1">
                  <TabsTrigger
                    value="agents"
                    className="h-8 flex-1 rounded-lg text-sm text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground"
                  >
                    Agents
                  </TabsTrigger>
                  <TabsTrigger
                    value="projects"
                    className="h-8 flex-1 rounded-lg text-sm text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground"
                  >
                    Projects
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="agents" className="sr-only">
                  Agents
                </TabsContent>
                <TabsContent value="projects" className="sr-only">
                  Projects
                </TabsContent>
              </Tabs>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon-sm"
                    aria-label="新建会话"
                    className="border-sidebar-border bg-card text-foreground"
                    onClick={() => onNewSession(newSessionCwd)}
                  >
                    <Plus />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">新建会话</TooltipContent>
              </Tooltip>
            </div>

            <InputGroup className="h-8 bg-card">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                aria-label="搜索 session"
                placeholder="搜索 session…"
                className="h-8 text-xs"
                onChange={(event) => setQuery(event.target.value)}
              />
            </InputGroup>
          </SidebarHeader>

          <SidebarContent className="min-h-0 w-full min-w-0 max-w-full overflow-hidden px-2 pb-2">
            <div className="h-full w-full min-w-0 overflow-x-hidden overflow-y-auto">
              <div className="flex w-full max-w-full min-w-0 flex-col gap-1 overflow-x-hidden pb-2">
                {groups.map((group) => {
                  const collapsed = tab === 'projects' && Boolean(collapsedGroups[group.key])
                  return (
                  <SidebarGroup key={group.key} className="w-full min-w-0 gap-0 p-0">
                    <Collapsible
                      open={!collapsed}
                      onOpenChange={(open) => {
                        if (tab === 'projects') {
                          setCollapsedGroups((current) => ({ ...current, [group.key]: !open }))
                        }
                      }}
                    >
                    <SidebarGroupLabel className="h-8 gap-2 px-2 text-[11px] font-semibold tracking-[0.01em] text-muted-foreground">
                      {tab === 'projects' ? (
                        <CollapsibleTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            className="-ml-1 h-5 w-5 text-muted-foreground"
                            aria-label={collapsed ? `展开 ${group.label}` : `收起 ${group.label}`}
                          >
                            <ChevronRight className={cn('transition-transform', !collapsed && 'rotate-90')} />
                          </Button>
                        </CollapsibleTrigger>
                      ) : null}
                      {tab === 'agents' ? (
                        <span
                          className={cn('size-1.5 shrink-0 rounded-full', group.dot ?? 'bg-muted-foreground/40')}
                        />
                      ) : (
                        <Folder className="shrink-0" strokeWidth={1.6} />
                      )}
                      <span className="min-w-0 flex-1 truncate">{group.label}</span>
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
                              aria-label={`${group.label} 操作`}
                              className="-mr-1 h-5 w-5 text-muted-foreground"
                            >
                              <MoreVertical />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" side="right">
                            <DropdownMenuGroup>
                              <DropdownMenuItem onSelect={() => onNewSession(group.key)}>
                                <Plus />
                                新增会话
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() => onRemoveProject(group.key)}
                              >
                                <Trash2 />
                                移除文件夹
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
                      <EmptyTitle className="text-sm">没有匹配的 session</EmptyTitle>
                      <EmptyDescription className="text-xs">
                        {query ? '换个关键词试试。' : '新建 session 后会显示在这里。'}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : null}
              </div>
            </div>
          </SidebarContent>

          <SidebarFooter className="gap-1 border-t border-sidebar-border px-4 py-3">
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="size-1.5 rounded-full bg-chart-2" />
              {projects} projects · {running} running
            </p>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  onClick={onSettings}
                  className="h-8 gap-2 px-0 text-[13px] text-muted-foreground hover:bg-transparent hover:text-foreground"
                >
                  <Settings2 strokeWidth={1.6} />
                  <span>Settings</span>
                </SidebarMenuButton>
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
  const status = STATUS[session.status]
  const rowRef = useRef<HTMLLIElement>(null)

  useEffect(() => {
    if (active) rowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <SidebarMenuItem ref={rowRef} className="min-w-0">
      <SidebarMenuButton
        isActive={active}
        onClick={onSelect}
        className="h-auto w-full min-w-0 items-start gap-2 rounded-xl px-2 py-2"
      >
        <span className={cn('mt-2 size-1.5 shrink-0 rounded-full', status.dot)} />
        <HarnessBadge harness={session.harnessId} />
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          <span className="flex w-full min-w-0 items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-[15px] leading-5 font-medium tracking-[-0.01em]">
              {sessionLabel(session)}
            </span>
            <span className="shrink-0 text-[11px] font-normal text-muted-foreground">
              {timeAgo(session.createdAt)}
            </span>
          </span>
          <span className="flex w-full min-w-0 items-center gap-1.5 text-[12px] font-normal text-muted-foreground">
            <span className="min-w-0 truncate">{session.model || session.harnessId}</span>
            <span aria-hidden>·</span>
            <span>{status.label}</span>
          </span>
        </span>
      </SidebarMenuButton>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuAction aria-label="session 操作">
            <MoreVertical />
          </SidebarMenuAction>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="right">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={onRename}>
              <Pencil />
              重命名
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onArchive}>
              <Archive />
              归档
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Trash2 />
              移除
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
    <span
      className="mt-0.5 flex size-5 shrink-0 items-center justify-center"
      title={pi ? 'Pi' : 'OMP'}
      aria-label={pi ? 'Pi' : 'OMP'}
    >
      <HarnessMark harness={harness} className={pi ? 'size-4' : 'size-4 rounded-[3px]'} />
    </span>
  )
}

function groupSessions(sessions: SessionSummary[], tab: SidebarTab): SessionGroup[] {
  if (tab === 'agents') {
    const groups = new Map<string, SessionGroup & { dot: string }>()
    for (const session of sessions) {
      const status = STATUS[session.status]
      const group = groups.get(status.group) ?? {
        key: status.group.toLowerCase(),
        label: status.group,
        dot: GROUP_DOT[status.group],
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
          AGENT_GROUP_ORDER.indexOf(a.label as (typeof AGENT_GROUP_ORDER)[number]) -
          AGENT_GROUP_ORDER.indexOf(b.label as (typeof AGENT_GROUP_ORDER)[number])
      )
  }

  const groups = new Map<string, SessionGroup>()
  for (const session of sessions) {
    const key = session.cwd
    const label = projectName(session.cwd)
    const group = groups.get(key) ?? { key, label, sessions: [] }
    group.sessions.push(session)
    groups.set(key, group)
  }
  const labels = new Map<string, number>()
  for (const group of groups.values()) labels.set(group.label, (labels.get(group.label) ?? 0) + 1)
  for (const [key, group] of groups) {
    if ((labels.get(group.label) ?? 0) > 1) {
      const path = key.split('/').filter(Boolean)
      group.label = `${path.at(-2) ?? ''}/${path.at(-1) ?? group.label}`
    }
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label))
}

function projectName(cwd: string): string {
  const parts = cwd.split('/').filter(Boolean)
  return parts.length === 0 ? 'Root' : parts.at(-1)!
}

function sessionLabel(session: SessionSummary): string {
  if (session.title) return session.title
  const project = projectName(session.cwd)
  return project === 'Root' ? `Root · ${session.id.slice(-4)}` : `${project} · ${session.id.slice(-4)}`
}

function timeAgo(value: string): string {
  const seconds = Math.max(1, Math.round((Date.now() - new Date(value).getTime()) / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.round(hours / 24)}d`
}
