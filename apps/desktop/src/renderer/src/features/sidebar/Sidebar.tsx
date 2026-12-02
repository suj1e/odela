import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  Archive,
  ArrowUpCircle,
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
import { Progress } from '@/components/ui/progress'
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
  { group: 'Working' | 'Blocked' | 'Done' | 'Idle' | 'Error'; label: string; dot: string }
> = {
  working: { group: 'Working', label: 'working', dot: 'bg-chart-3 animate-pulse' },
  blocked: { group: 'Blocked', label: 'blocked', dot: 'bg-status-blocked' },
  done: { group: 'Done', label: 'done', dot: 'bg-chart-2' },
  idle: { group: 'Idle', label: 'idle', dot: 'bg-muted-foreground/40' },
  error: { group: 'Error', label: 'error', dot: 'bg-destructive' }
}

const AGENT_GROUP_ORDER = ['Working', 'Blocked', 'Done', 'Idle', 'Error'] as const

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
          aria-label="侧边栏"
          className="h-full w-full border-r border-sidebar-border bg-canvas text-sidebar-foreground"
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
                    className="h-8 flex-1 rounded-lg text-sm text-muted-foreground data-[state=active]:bg-surface data-[state=active]:text-foreground"
                  >
                    Agents
                  </TabsTrigger>
                  <TabsTrigger
                    value="projects"
                    className="h-8 flex-1 rounded-lg text-sm text-muted-foreground data-[state=active]:bg-surface data-[state=active]:text-foreground"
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
                    className="border-sidebar-border bg-surface text-foreground"
                    onClick={() => onNewSession(newSessionCwd)}
                  >
                    <Plus />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">新建会话</TooltipContent>
              </Tooltip>
            </div>

            <InputGroup className="h-8 bg-surface">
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
                  const groupStateKey = `${tab}:${group.key}`
                  const collapsed = Boolean(collapsedGroups[groupStateKey])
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
                          aria-label={collapsed ? `展开 ${group.label}` : `收起 ${group.label}`}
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
            <div className="flex items-center justify-between gap-2">
              <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                <span className="size-1.5 shrink-0 rounded-full bg-chart-2" />
                <span className="truncate">
                  {projects} projects · {working} working
                </span>
              </p>
              {updateState.status === 'available' ||
              updateState.status === 'downloading' ||
              updateState.status === 'downloaded' ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="查看更新"
                      className="shrink-0 text-primary hover:bg-transparent hover:text-primary"
                      onClick={onUpdateClick}
                    >
                      <ArrowUpCircle className="size-5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    {updateState.status === 'available'
                      ? `发现新版本 ${updateState.availableVersion ?? ''}`.trim()
                      : updateState.status === 'downloading'
                        ? `正在下载更新 ${Math.round(updateState.percent ?? 0)}%`
                        : '更新已准备好，点击重启安装'}
                  </TooltipContent>
                </Tooltip>
              ) : null}
            </div>
            {updateState.status === 'downloading' ? (
              <div className="flex flex-col gap-1 pt-1">
                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>下载更新</span>
                  <span className="tabular-nums">{Math.round(updateState.percent ?? 0)}%</span>
                </div>
                <Progress value={updateState.percent ?? 0} className="h-1" />
              </div>
            ) : null}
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
  const working = session.status === 'working'
  const rowRef = useRef<HTMLLIElement>(null)

  useEffect(() => {
    if (active) rowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <SidebarMenuItem ref={rowRef} className="min-w-0">
      <SidebarMenuButton
        isActive={active}
        onClick={onSelect}
        data-compact-row
        className="h-9 w-full min-w-0 items-center gap-2 rounded-xl px-2 pr-7"
      >
        <span className={cn('size-1.5 shrink-0 rounded-full', status.dot)} />
        <HarnessBadge harness={session.harnessId} />
        <span className="min-w-0 flex-1 truncate text-[14px] leading-5 font-medium tracking-[-0.01em]">
          {sessionLabel(session)}
        </span>
      </SidebarMenuButton>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuAction
            aria-label={working ? '正在运行，打开会话操作' : 'session 操作'}
            aria-busy={working || undefined}
            title={working ? '正在运行 · 打开会话操作' : 'session 操作'}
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
      className="flex size-5 shrink-0 items-center justify-center"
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


