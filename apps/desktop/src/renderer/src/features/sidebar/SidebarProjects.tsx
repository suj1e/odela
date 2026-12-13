import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Folder, FolderOpen, GripVertical, MoreVertical, Pin, PinOff, Plus, Trash2 } from 'lucide-react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { SessionSummary } from '@shared/ipc'
import { cn } from 'cn'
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
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu
} from '@/components/ui/sidebar'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useSettings } from '@/features/settings/SettingsContext'
import { SessionRow } from './SessionRow'
import { orderProjects, reorderUnpinned, type ProjectGroup } from './sidebar-groups'

export function SidebarProjects({
  groups,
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
  onCopyLastReply
}: {
  groups: ProjectGroup[]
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
}): React.JSX.Element {
  const { t } = useTranslation()
  const { settings, setMany } = useSettings()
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

  const ordered = orderProjects(groups, settings.projectOrder, settings.pinnedProjects)
  const pinnedSet = new Set(settings.pinnedProjects)
  const pinnedGroups = ordered.filter((group) => pinnedSet.has(group.key))
  const unpinnedGroups = ordered.filter((group) => !pinnedSet.has(group.key))
  const allKeys = ordered.map((group) => group.key)

  const updatePreferences = (projectOrder: string[], pinnedProjects: string[]): void => {
    const normalized = [...projectOrder, ...allKeys.filter((key) => !projectOrder.includes(key))]
    setMany({ projectOrder: normalized, pinnedProjects })
  }

  const pinProject = (key: string): void => {
    const nextPinned = pinnedSet.has(key)
      ? settings.pinnedProjects.filter((item) => item !== key)
      : [key, ...settings.pinnedProjects.filter((item) => item !== key)]
    updatePreferences(settings.projectOrder, nextPinned)
  }

  const reorderPinned = (oldIndex: number, newIndex: number): void => {
    const visible = pinnedGroups.map((group) => group.key)
    const stale = settings.pinnedProjects.filter((key) => !visible.includes(key))
    updatePreferences(settings.projectOrder, [...arrayMove(visible, oldIndex, newIndex), ...stale])
  }

  const reorderProjects = (oldIndex: number, newIndex: number): void => {
    updatePreferences(
      reorderUnpinned(settings.projectOrder, settings.pinnedProjects, oldIndex, newIndex, allKeys),
      settings.pinnedProjects
    )
  }

  const shared = {
    collapsedGroups,
    onToggleGroup: (key: string, open: boolean) =>
      setCollapsedGroups((current) => ({ ...current, [key]: !open })),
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
    pinProject
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-1 overflow-x-hidden pb-2">
      {pinnedGroups.length > 0 ? (
        <SortableProjectList groups={pinnedGroups} pinned onReorder={reorderPinned} {...shared} />
      ) : null}
      {unpinnedGroups.length > 0 ? (
        <SortableProjectList
          groups={unpinnedGroups}
          pinned={false}
          onReorder={reorderProjects}
          {...shared}
        />
      ) : null}
    </div>
  )
}

type ProjectRowProps = {
  group: ProjectGroup
  pinned: boolean
  collapsed: boolean
  activeSessionId: string | null
  onToggleGroup: (key: string, open: boolean) => void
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
  pinProject: (key: string) => void
  sortable: boolean
}

function SortableProjectList({
  groups,
  pinned,
  onReorder,
  collapsedGroups,
  onToggleGroup,
  ...rowProps
}: {
  groups: ProjectGroup[]
  pinned: boolean
  onReorder: (oldIndex: number, newIndex: number) => void
  collapsedGroups: Record<string, boolean>
  onToggleGroup: (key: string, open: boolean) => void
} & Omit<ProjectRowProps, 'group' | 'pinned' | 'collapsed' | 'onToggleGroup' | 'sortable'>): React.JSX.Element {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  const sortable = groups.length > 1

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return
        const oldIndex = groups.findIndex((group) => group.key === active.id)
        const newIndex = groups.findIndex((group) => group.key === over.id)
        if (oldIndex >= 0 && newIndex >= 0) onReorder(oldIndex, newIndex)
      }}
    >
      <SortableContext items={groups.map((group) => group.key)} strategy={verticalListSortingStrategy}>
        {groups.map((group) => (
          <ProjectRow
            key={group.key}
            group={group}
            pinned={pinned}
            collapsed={Boolean(collapsedGroups[group.key])}
            onToggleGroup={onToggleGroup}
            sortable={sortable}
            {...rowProps}
          />
        ))}
      </SortableContext>
    </DndContext>
  )
}

function ProjectRow({
  group,
  pinned,
  collapsed,
  activeSessionId,
  onToggleGroup,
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
  pinProject,
  sortable
}: ProjectRowProps): React.JSX.Element {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: group.key,
    disabled: !sortable
  })
  const style = { transform: CSS.Transform.toString(transform), transition }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn('group/project w-full min-w-0', isDragging && 'relative z-10 opacity-50')}
    >
      <SidebarGroup className="w-full min-w-0 gap-1 p-0">
        <Collapsible
          open={!collapsed}
          onOpenChange={(open) => onToggleGroup(group.key, open)}
        >
          <SidebarGroupLabel className="group/header relative h-9 gap-1 px-0 text-xs font-medium tracking-[0.01em] text-muted-foreground">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex h-full w-full min-w-0 items-center gap-2 rounded-[10px] px-2 pr-[60px] text-left hover:bg-state-hover"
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
                {pinned ? (
                  <Pin className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                ) : null}
              </button>
            </CollapsibleTrigger>

            {sortable ? (
              <div className="absolute top-1/2 right-8 -translate-y-1/2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t('shell.sidebar.reorder', { label: group.label })}
                  className="size-6 cursor-grab opacity-0 pointer-events-none transition-opacity group-hover/header:opacity-100 group-hover/header:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto active:cursor-grabbing [@media(hover:none)]:opacity-100 [@media(hover:none)]:pointer-events-auto"
                  {...attributes}
                  {...listeners}
                >
                  <GripVertical className="size-4" />
                </Button>
              </div>
            ) : null}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t('shell.sidebar.actions', { label: group.label })}
                  className="absolute top-1/2 right-1 size-6 -translate-y-1/2 text-muted-foreground active:translate-y-[-50%]"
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
                  <DropdownMenuItem onSelect={() => pinProject(group.key)}>
                    {pinned ? <PinOff /> : <Pin />}
                    {pinned ? t('shell.sidebar.unpin') : t('shell.sidebar.pin')}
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
                    onFork={() => onForkSession(session)}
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
    </div>
  )
}
