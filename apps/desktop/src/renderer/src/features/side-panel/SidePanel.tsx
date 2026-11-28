import { useCallback, useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2, MoreHorizontal, PanelRightClose, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { BrowserPane } from '@/features/browser/BrowserPane'
import { ChangesPane } from '@/features/files/ChangesPane'
import { FilesPane } from '@/features/files/FilesPane'
import { SubagentsPane } from '@/features/subagents/SubagentsPane'
import { TerminalPane } from '@/features/terminal/TerminalPane'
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
  onOpenTab: (id: RightTab) => void
  onSelectTab: (id: RightTab) => void
  onCloseTab: (id: RightTab) => void
  onCloseOtherTabs: () => void
  onCloseAllTabs: () => void
  onHide: () => void
  onToggleMaximize: () => void
  onReorderTabs: (tabs: RightTab[]) => void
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
  onOpenTab,
  onSelectTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseAllTabs,
  onHide,
  onToggleMaximize,
  onReorderTabs
}: SidePanelProps): React.JSX.Element {
  const [titles, setTitles] = useState<Record<RightTab, string>>(INITIAL_TITLES)
  const [mounted, setMounted] = useState<RightTab[]>(() => tabs)
  const [dragTab, setDragTab] = useState<RightTab | null>(null)
  const tabsRef = useRef<HTMLDivElement>(null)

  const setTitle = useCallback((id: RightTab, title: string) => {
    setTitles((current) => (current[id] === title ? current : { ...current, [id]: title }))
  }, [])

  const onFilesTitle = useCallback(
    (title: string) => setTitle('files', title),
    [setTitle]
  )
  const onBrowserTitle = useCallback(
    (title: string) => setTitle('browser', title),
    [setTitle]
  )
  const onTerminalTitle = useCallback(
    (title: string) => setTitle('terminal', title),
    [setTitle]
  )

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

  const availableTabs = RIGHT_TABS.filter((tab) => !tabs.includes(tab.id))
  const panelClass = !open
    ? 'hidden'
    : sheet
      ? 'fixed top-11 right-2 bottom-2 z-30 flex min-h-0 w-[min(520px,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border border-[#dedbd0] bg-[#faf9f4] shadow-2xl'
      : maximized
        ? 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#faf9f4]'
        : 'flex h-full min-h-0 min-w-0 w-full flex-col overflow-hidden bg-[#faf9f4]'

  function tabMeta(id: RightTab): (typeof RIGHT_TABS)[number] {
    return RIGHT_TABS.find((tab) => tab.id === id) ?? RIGHT_TABS[0]
  }

  return (
    <>
      {sheet && open ? (
        <button
          type="button"
          aria-label="关闭右侧栏"
          className="fixed inset-0 z-20 bg-black/15"
          onClick={onHide}
        />
      ) : null}

      <aside aria-label="右侧栏" className={panelClass}>

        <Tabs
          value={activeTab ?? ''}
          onValueChange={(value) => {
            if (value) onSelectTab(value as RightTab)
          }}
          className="contents"
        >
        <div className="flex h-10 shrink-0 items-center border-b border-[#e6e2d7] bg-[#f3f1e9] pr-1 pl-1.5">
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
                    className={`group flex h-7 max-w-[180px] shrink-0 items-center rounded-lg border transition-colors ${
                      active
                        ? 'border-[#dedbd0] bg-[#faf9f4] text-[#25231e] shadow-[0_1px_0_rgba(255,255,255,0.8)_inset]'
                        : 'border-transparent text-[#7f7a6f] hover:bg-[#e9e6dc] hover:text-[#514c43]'
                    } ${dragTab === id ? 'opacity-45' : ''}`}
                  >
                    <TabsTrigger
                      value={id}
                      title={`${title} · ${label} (${shortcut})`}
                      className="h-full min-w-0 flex-none gap-1.5 rounded-md border-0 bg-transparent px-0 pr-1 pl-2.5 text-[#7f7a6f] shadow-none data-[state=active]:bg-transparent data-[state=active]:text-[#25231e] data-[state=active]:shadow-none"
                    >
                      <Icon
                        className={`size-3.5 shrink-0 ${active ? TAB_TINT[id] : 'text-[#9b978d]'}`}
                      />
                      <span className="truncate text-[12px] font-medium">{title}</span>
                    </TabsTrigger>
                    <button
                      type="button"
                      aria-label={`关闭 ${title}`}
                      className="mr-1 flex size-4 shrink-0 items-center justify-center rounded text-[#9b978d] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[#e2dfd4] hover:text-[#514c43] focus-visible:opacity-100"
                      onClick={() => onCloseTab(id)}
                    >
                      <X className="size-3" />
                    </button>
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
                  className="shrink-0 text-[#8a867c] hover:bg-[#e9e6dc]"
                >
                  <Plus className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                side="bottom"
                className="w-56 rounded-xl border-[#dedbd0] bg-[#fbfaf6] p-1.5 shadow-xl"
              >
                {availableTabs.length > 0 ? (
                  availableTabs.map(({ id, label, icon: Icon, shortcut }) => (
                    <DropdownMenuItem
                      key={id}
                      onSelect={() => onOpenTab(id)}
                      className="h-8 cursor-pointer gap-2 rounded-md px-2 text-[12px] focus:bg-[#eceae2]"
                    >
                      <Icon className="size-3.5 text-[#7f7a6f]" />
                      <span>{label}</span>
                      <DropdownMenuShortcut className="ml-auto text-[10px] tracking-normal text-[#9b978d]">
                        {shortcut}
                      </DropdownMenuShortcut>
                    </DropdownMenuItem>
                  ))
                ) : (
                  <DropdownMenuLabel className="px-2 py-1.5 text-[11px] font-normal text-[#9b978d]">
                    所有工具已打开
                  </DropdownMenuLabel>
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
                  className="text-[#8a867c]"
                >
                  <MoreHorizontal className="size-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                side="bottom"
                className="w-52 rounded-xl border-[#dedbd0] bg-[#fbfaf6] p-1.5 shadow-xl"
              >
                <DropdownMenuItem
                  disabled={!activeTab || tabs.length < 2}
                  onSelect={onCloseOtherTabs}
                  className="h-8 rounded-md px-2 text-[12px] focus:bg-[#eceae2]"
                >
                  关闭其他标签页
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={tabs.length === 0}
                  onSelect={onCloseAllTabs}
                  className="h-8 rounded-md px-2 text-[12px] focus:bg-[#eceae2]"
                >
                  关闭全部标签页
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {!sheet ? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={maximized ? '还原右侧栏' : '最大化右侧栏'}
                title={maximized ? '还原右侧栏' : '最大化右侧栏'}
                className="text-[#8a867c]"
                onClick={onToggleMaximize}
              >
                {maximized ? (
                  <Minimize2 className="size-3.5" />
                ) : (
                  <Maximize2 className="size-3.5" />
                )}
              </Button>
            ) : null}

            <Button
              variant="ghost"
              size="icon-sm"
              className="text-[#8a867c]"
              aria-label="隐藏右侧栏"
              title="隐藏右侧栏 (⌘\\)"
              onClick={onHide}
            >
              <PanelRightClose className="size-3.5" />
            </Button>
          </div>
        </div>
        </Tabs>

        <div className={activeTab ? 'relative min-h-0 min-w-0 flex-1 overflow-hidden' : 'hidden'}>
          {mounted.includes('browser') ? (
            <div className={activeTab === 'browser' ? 'h-full min-w-0 overflow-hidden' : 'hidden'}>
              <BrowserPane
                active={open && activeTab === 'browser'}
                suspended={browserSuspended}
                onTitleChange={onBrowserTitle}
              />
            </div>
          ) : null}
          {mounted.includes('files') ? (
            <div className={activeTab === 'files' ? 'h-full min-w-0 overflow-hidden' : 'hidden'}>
              <FilesPane root={cwd} onTitleChange={onFilesTitle} />
            </div>
          ) : null}
          {mounted.includes('changes') ? (
            <div className={activeTab === 'changes' ? 'h-full min-w-0 overflow-hidden' : 'hidden'}>
              <ChangesPane root={cwd} />
            </div>
          ) : null}
          {mounted.includes('terminal') ? (
            <div className={activeTab === 'terminal' ? 'h-full min-w-0 overflow-hidden' : 'hidden'}>
              <TerminalPane
                root={cwd}
                active={open && activeTab === 'terminal'}
                onTitleChange={onTerminalTitle}
              />
            </div>
          ) : null}
          {mounted.includes('subagents') ? (
            <div className={activeTab === 'subagents' ? 'h-full min-w-0 overflow-hidden' : 'hidden'}>
              <SubagentsPane sessionId={sessionId} />
            </div>
          ) : null}
        </div>

        {!activeTab ? (
          <SidePanelEmpty availableTabs={availableTabs} onOpenTab={onOpenTab} />
        ) : null}
      </aside>
    </>
  )
}
