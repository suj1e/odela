import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Folder,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  X
} from 'lucide-react'
import type { SessionSummary } from '@shared/ipc'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { AddSpaceDialog } from '@/features/spaces/AddSpaceDialog'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { HarnessMark } from './HarnessMark'

type SidebarTab = 'agents' | 'projects'

const STATUS: Record<
  SessionSummary['status'],
  { group: 'Blocked' | 'Working' | 'Done' | 'Idle'; label: string; dot: string }
> = {
  running: { group: 'Working', label: 'working', dot: 'bg-amber-500' },
  idle: { group: 'Done', label: 'idle', dot: 'bg-emerald-600' },
  failed: { group: 'Blocked', label: 'error', dot: 'bg-red-500' },
  disconnected: { group: 'Blocked', label: 'disconnected', dot: 'bg-red-500' }
}

const AGENT_GROUP_ORDER = ['Blocked', 'Working', 'Done', 'Idle'] as const
const GROUP_DOT: Record<(typeof AGENT_GROUP_ORDER)[number], string> = {
  Blocked: 'bg-red-500',
  Working: 'bg-amber-500',
  Done: 'bg-emerald-600',
  Idle: 'bg-stone-300'
}

export function Sidebar({
  sessions,
  activeSessionId,
  onSelectSession,
  onSettings
}: {
  sessions: SessionSummary[]
  activeSessionId: string | null
  onSelectSession: (session: SessionSummary) => void
  onSettings: () => void
}): React.JSX.Element {
  const [tab, setTab] = useState<SidebarTab>('projects')
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)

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

  return (
    <aside className="flex w-[280px] shrink-0 flex-col border-r border-[#e6e2d7] bg-[#f7f5ef] text-[#25231e] min-[1180px]:w-[300px]">
      <div className="flex items-center gap-1.5 px-3 pt-3 pb-2">
        <ToggleGroup
          type="single"
          value={tab}
          onValueChange={(value) => {
            if (value === 'agents' || value === 'projects') setTab(value)
          }}
          spacing={2}
          className="h-10 min-w-0 flex-1 rounded-xl bg-[#eceae2] p-1"
        >
          {(['agents', 'projects'] as const).map((value) => (
            <ToggleGroupItem
              key={value}
              value={value}
              aria-label={value}
              className="h-8 flex-1 rounded-lg px-2 text-sm capitalize text-[#8a867c] data-[state=on]:bg-[#fbfaf6] data-[state=on]:text-[#25231e] data-[state=on]:shadow-sm"
            >
              {value}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="搜索"
          className="text-[#87837a]"
          onClick={() => setSearchOpen((open) => !open)}
        >
          <Search className="size-4" />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="新建 space"
          className="border-[#dedbd0] bg-[#fbfaf6] text-[#4d4941]"
          onClick={() => setAddOpen(true)}
        >
          <Plus className="size-4" />
        </Button>
      </div>

      {searchOpen ? (
        <div className="flex items-center gap-1.5 border-b border-[#e6e2d7] px-3 pb-2">
          <Search className="size-3.5 shrink-0 text-[#8a867c]" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索 session…"
            className="h-7 min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-[#a19d93]"
            autoFocus
          />
          <button
            type="button"
            aria-label="关闭搜索"
            onClick={() => {
              setQuery('')
              setSearchOpen(false)
            }}
            className="text-[#8a867c]"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {groups.map((group) => (
          <section key={group.key} className="mb-3">
            <div className="flex items-center gap-2 px-2 py-2">
              {tab === 'agents' ? (
                <span className={`size-1.5 shrink-0 rounded-full ${group.dot ?? 'bg-stone-300'}`} />
              ) : (
                <Folder className="size-4 shrink-0" strokeWidth={1.6} />
              )}
              <span
                className={`min-w-0 flex-1 truncate ${
                  tab === 'agents'
                    ? 'text-[11px] font-semibold tracking-[0.01em] text-[#8a867c]'
                    : 'text-[13px] font-semibold text-[#5f5a50]'
                }`}
              >
                {group.label}
              </span>
              <span className="text-[11px] font-normal text-[#aaa69b]">{group.sessions.length}</span>
            </div>
            <div className="grid gap-0.5">
              {group.sessions.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  active={session.id === activeSessionId}
                  onSelect={() => onSelectSession(session)}
                />
              ))}
            </div>
          </section>
        ))}
        {groups.length === 0 ? (
          <p className="px-2 py-8 text-center text-xs text-[#9a968b]">没有匹配的 session。</p>
        ) : null}
      </div>

      <div className="border-t border-[#e6e2d7] px-4 py-3 text-xs text-[#8a867c]">
        <div className="flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-emerald-600" />
          {projects} projects · {running} running
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="mt-1 h-8 w-full justify-start gap-2 px-0 text-[13px] text-[#6d685e] hover:bg-transparent hover:text-[#25231e]"
          onClick={onSettings}
        >
          <Settings2 className="size-4" strokeWidth={1.6} />
          Settings
        </Button>
      </div>

      <AddSpaceDialog open={addOpen} onOpenChange={setAddOpen} />
    </aside>
  )
}

function SessionRow({
  session,
  active,
  onSelect
}: {
  session: SessionSummary;
  active: boolean;
  onSelect: () => void;
}): React.JSX.Element {
  const status = STATUS[session.status]
  const [copied, setCopied] = useState(false)
  const rowRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (active) rowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  async function copyPath(): Promise<void> {
    await navigator.clipboard.writeText(session.cwd)
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  return (
    <div
      ref={rowRef}
      className={`group relative flex min-w-0 items-stretch gap-2 rounded-xl px-2 py-2 ${
        active ? 'bg-[#efede4]' : 'hover:bg-[#f1efe7]'
      }`}
    >
      <span className={`mt-2 size-1.5 shrink-0 rounded-full ${status.dot}`} />
      <HarnessBadge harness={session.harnessId} />
      <button type="button" className="min-w-0 flex-1 text-left" onClick={onSelect}>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-[15px] leading-5 font-medium tracking-[-0.01em]">
            {sessionLabel(session)}
          </span>
          <span className="shrink-0 text-[11px] text-[#aaa69b]">
            {timeAgo(session.createdAt)}
          </span>
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-[#aaa69b]">
          <span className="min-w-0 truncate">{session.model || session.harnessId}</span>
          <span>·</span>
          <span>{status.label}</span>
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="session 操作"
            className="mt-1 flex size-6 shrink-0 items-center justify-center rounded-md text-[#aaa69b] opacity-0 hover:bg-[#e6e2d7] hover:text-[#4d4941] group-hover:opacity-100"
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onSelect}>Open</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void copyPath()}>
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? 'Copied' : 'Copy path'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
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

function groupSessions(
  sessions: SessionSummary[],
  tab: SidebarTab
): Array<{ key: string; label: string; dot?: string; sessions: SessionSummary[] }> {
  if (tab === 'agents') {
    const groups = new Map<
      string,
      { key: string; label: string; dot: string; sessions: SessionSummary[] }
    >()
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

  const groups = new Map<string, { key: string; label: string; sessions: SessionSummary[] }>()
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
