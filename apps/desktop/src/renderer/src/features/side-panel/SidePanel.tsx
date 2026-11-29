import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal, Plus, X } from 'lucide-react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
const BrowserPane = lazy(() =>
  import('@/features/browser/BrowserPane').then((module) => ({ default: module.BrowserPane }))
)
const ChangesPane = lazy(() =>
  import('@/features/files/ChangesPane').then((module) => ({ default: module.ChangesPane }))
)
const FilesPane = lazy(() =>
  import('@/features/files/FilesPane').then((module) => ({ default: module.FilesPane }))
)
const HistoryPane = lazy(() =>
  import('@/features/history/HistoryPane').then((module) => ({ default: module.HistoryPane }))
)
const GoalPane = lazy(() =>
  import('@/features/goal/GoalPane').then((module) => ({ default: module.GoalPane }))
)
const RecapPane = lazy(() =>
  import('@/features/recap/RecapPane').then((module) => ({ default: module.RecapPane }))
)
const SubagentsPane = lazy(() =>
  import('@/features/subagents/SubagentsPane').then((module) => ({ default: module.SubagentsPane }))
)
const TerminalPane = lazy(() =>
  import('@/features/terminal/TerminalPane').then((module) => ({ default: module.TerminalPane }))
)
import { SidePanelEmpty } from './SidePanelEmpty'
import { INITIAL_TITLES, RIGHT_TABS, TAB_TINT } from './tabs'
import type { RightTab } from './types'

export { RIGHT_TABS } from './tabs'
export type { RightTab } from './types'

interface SidePanelProps {
  open: boolean
  sheet: boolean
  tabs: RightTab[]
  activeTab: RightTab | null
  maximized: boolean
  browserSuspended: boolean
  cwd: string
  sessionId: string
  onSessionChanged: () => void
  allowedTabs?: RightTab[]
  onOpenTab: (id: RightTab) => void
  onSelectTab: (id: RightTab) => void
  onCloseTab: (id: RightTab) => void
  onCloseOtherTabs: () => void
  onCloseAllTabs: () => void
  onHide: () => void
  onReorderTabs: (tabs: RightTab[]) => void
}

function Pane({ active, children }: { active: boolean; children: ReactNode }): React.JSX.Element {
  return (
    <div className={cn(active ? 'h-full min-w-0 overflow-hidden' : 'hidden')}>{children}</div>
  )
}

function PaneFallback(): React.JSX.Element {
  return <div className="flex h-full items-center justify-center text-xs text-muted-foreground">加载中…</div>
}

export function SidePanel({
  open,
  sheet,
  tabs,
  activeTab,
  maximized,
  browserSuspended,
  cwd,
  sessionId,
  onSessionChanged,
  allowedTabs,
  onOpenTab,
  onSelectTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseAllTabs,
  onHide,
  onReorderTabs
}: SidePanelProps): React.JSX.Element {
  const [titles, setTitles] = useState<Record<RightTab, string>>(INITIAL_TITLES)
  const [mounted, setMounted] = useState<RightTab[]>(() => tabs)
  const [dragTab, setDragTab] = useState<RightTab | null>(null)
  const tabsRef = useRef<HTMLDivElement>(null)

  const setTitle = useCallback((id: RightTab, title: string) => {
    setTitles((current) => (current[id] === title ? current : { ...current, [id]: title }))
  }, [])

  const onFilesTitle = useCallback((title: string) => setTitle('files', title), [setTitle])
  const onBrowserTitle = useCallback((title: string) => setTitle('browser', title), [setTitle])
  const onTerminalTitle = useCallback((title: string) => setTitle('terminal', title), [setTitle])

  useEffect(() => {
    setMounted((current) => {
      const missing = tabs.filter((tab) => !current.includes(tab))
      return missing.length === 0 ? current : [...current, ...missing]
    })
  }, [tabs])

  useEffect(() => {
    const container = tabsRef.current
    if (!container) return
    const active = container.querySelector<HTMLElement>('[data-active="true"]')
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeTab, open, tabs])

  const availableTabs = RIGHT_TABS.filter(
    (tab) => !tabs.includes(tab.id) && (!allowedTabs || allowedTabs.includes(tab.id))
  )

  function tabMeta(id: RightTab): (typeof RIGHT_TABS)[number] {
    return RIGHT_TABS.find((tab) => tab.id === id) ?? RIGHT_TABS[0]
  }

  const body = (
    <>
      <Tabs
        value={activeTab ?? ''}
        onValueChange={(value) => {
          if (value) onSelectTab(value as RightTab)
        }}
        className="contents"
      >
        <div className="flex h-10 shrink-0 items-center border-b border-border bg-muted/60 pr-1 pl-1.5">
          <div
            ref={tabsRef}
            className="flex min-w-0 flex-1 items-center overflow-x-auto [scrollbar-width:none]"
          >
            <TabsList className="h-auto w-full min-w-0 justify-start gap-0.5 overflow-x-auto bg-transparent p-0 [scrollbar-width:none]">
              {tabs.map((id) => {
                const { label, icon: Icon, shortcut } = tabMeta(id)
                const title = titles[id] || label
                const active = activeTab === id
                return (
                  <div
                    key={id}
                    draggable
                    data-active={active}
                    onDragStart={(event) => {
                      setDragTab(id)
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault()
                      if (!dragTab || dragTab === id) {
                        setDragTab(null)
                        return
                      }
                      const from = tabs.indexOf(dragTab)
                      const to = tabs.indexOf(id)
                      if (from >= 0 && to >= 0) {
                        const next = [...tabs]
                        const [moved] = next.splice(from, 1)
                        next.splice(to, 0, moved)
                        onReorderTabs(next)
                      }
                      setDragTab(null)
                    }}
                    onDragEnd={() => setDragTab(null)}
                    className={cn(
                      'group flex h-7 max-w-[180px] shrink-0 items-center rounded-lg border transition-colors',
                      active
                        ? 'border-border bg-card text-foreground shadow-sm'
                        : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
                      dragTab === id && 'opacity-45'
                    )}
                  >
                    <TabsTrigger
                      value={id}
                      title={`${title} · ${label} (${shortcut})`}
                      className="h-full min-w-0 flex-none gap-1.5 rounded-md border-0 bg-transparent px-0 pr-1 pl-2.5 text-muted-foreground shadow-none data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none"
                    >
                      <Icon className={cn('shrink-0', active ? TAB_TINT[id] : 'text-muted-foreground')} />
                      <span className="truncate text-[12px] font-medium">{title}</span>
                    </TabsTrigger>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`关闭 ${title}`}
                      className="mr-1 size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-accent focus-visible:opacity-100"
                      onClick={() => onCloseTab(id)}
                    >
                      <X />
                    </Button>
                  </div>
                )
              })}
            </TabsList>
          </div>

          <div className="ml-1 flex shrink-0 items-center gap-0.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="打开工具"
                  title="打开工具"
                  className="shrink-0 text-muted-foreground hover:bg-accent"
                >
                  <Plus />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="bottom" className="w-56">
                {availableTabs.length > 0 ? (
                  <DropdownMenuGroup>
                    {availableTabs.map(({ id, label, icon: Icon, shortcut }) => (
                      <DropdownMenuItem key={id} onSelect={() => onOpenTab(id)}>
                        <Icon />
                        <span>{label}</span>
                        <DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                ) : (
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                      所有工具已打开
                    </DropdownMenuLabel>
                  </DropdownMenuGroup>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="标签页操作"
                  title="标签页操作"
                  className="text-muted-foreground"
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="bottom" className="w-52">
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    disabled={!activeTab || tabs.length < 2}
                    onSelect={onCloseOtherTabs}
                  >
                    关闭其他标签页
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={tabs.length === 0} onSelect={onCloseAllTabs}>
                    关闭全部标签页
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>

          </div>
        </div>
      </Tabs>

      <div className={activeTab ? 'relative min-h-0 min-w-0 flex-1 overflow-hidden' : 'hidden'}>
        {mounted.includes('browser') ? (
          <Suspense fallback={<PaneFallback />}>
            <Pane active={activeTab === 'browser'}>
              <BrowserPane
                active={open && activeTab === 'browser'}
                suspended={browserSuspended}
                onTitleChange={onBrowserTitle}
              />
            </Pane>
          </Suspense>
        ) : null}
        {mounted.includes('files') ? (
          <Suspense fallback={<PaneFallback />}>
            <Pane active={activeTab === 'files'}>
              <FilesPane root={cwd} onTitleChange={onFilesTitle} />
            </Pane>
          </Suspense>
        ) : null}
        {mounted.includes('changes') ? (
          <Suspense fallback={<PaneFallback />}>
            <Pane active={activeTab === 'changes'}>
              <ChangesPane root={cwd} />
            </Pane>
          </Suspense>
        ) : null}
        {mounted.includes('terminal') ? (
          <Suspense fallback={<PaneFallback />}>
            <Pane active={activeTab === 'terminal'}>
              <TerminalPane
                root={cwd}
                active={open && activeTab === 'terminal'}
                onTitleChange={onTerminalTitle}
              />
            </Pane>
          </Suspense>
        ) : null}
        {mounted.includes('goal') ? (
          <Suspense fallback={<PaneFallback />}>
            <Pane active={activeTab === 'goal'}>
              <GoalPane sessionId={sessionId} />
            </Pane>
          </Suspense>
        ) : null}
        {mounted.includes('recap') ? (
          <Suspense fallback={<PaneFallback />}>
            <Pane active={activeTab === 'recap'}>
              <RecapPane sessionId={sessionId} />
            </Pane>
          </Suspense>
        ) : null}
        {mounted.includes('history') ? (
          <Suspense fallback={<PaneFallback />}>
            <Pane active={activeTab === 'history'}>
              <HistoryPane sessionId={sessionId} onChanged={onSessionChanged} />
            </Pane>
          </Suspense>
        ) : null}
        {mounted.includes('subagents') ? (
          <Suspense fallback={<PaneFallback />}>
            <Pane active={activeTab === 'subagents'}>
              <SubagentsPane sessionId={sessionId} />
            </Pane>
          </Suspense>
        ) : null}
      </div>

      {!activeTab ? <SidePanelEmpty availableTabs={availableTabs} onOpenTab={onOpenTab} /> : null}
    </>
  )

  if (sheet) {
    return (
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onHide()
        }}
      >
        <SheetContent
          side="right"
          showCloseButton={false}
          className="gap-0 overflow-hidden rounded-2xl border border-border bg-card p-0 shadow-2xl data-open:animate-none data-closed:animate-none data-[side=right]:inset-y-auto data-[side=right]:top-11 data-[side=right]:right-2 data-[side=right]:bottom-2 data-[side=right]:h-auto data-[side=right]:w-[min(520px,calc(100vw-1rem))] data-[side=right]:sm:max-w-[520px]"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>右侧栏</SheetTitle>
            <SheetDescription>会话工具面板</SheetDescription>
          </SheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <aside
      aria-label="右侧栏"
      className={cn(
        !open
          ? 'hidden'
          : maximized
            ? 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card'
            : 'flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-card'
      )}
    >
      {body}
    </aside>
  )
}
