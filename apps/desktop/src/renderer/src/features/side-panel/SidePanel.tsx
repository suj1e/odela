import { Fragment, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleDot, Maximize2, Minimize2, Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Hint } from '@/features/hints/Hint'
import { clearDocumentDraft } from '@/features/files/document-drafts'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet'
const BrowserPane = lazy(() =>
  import('@/features/browser/BrowserPane').then((module) => ({ default: module.BrowserPane }))
)
const ChangesPane = lazy(() =>
  import('@/features/files/ChangesPane').then((module) => ({ default: module.ChangesPane }))
)
const FilesExplorerPane = lazy(() =>
  import('@/features/files/FilesExplorerPane').then((module) => ({
    default: module.FilesExplorerPane
  }))
)
const PluginTabHost = lazy(() =>
  import('@/features/tabs/PluginTabHost').then((module) => ({
    default: module.PluginTabHost
  }))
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
import { RIGHT_TABS } from './tabs'
import type { RightTab, SidePanelTab } from './types'

const TAB_CAPSULE = 'flex h-[34px] w-full min-w-0 items-center gap-2 rounded-[12px] px-3 text-[13px] transition-colors'
const TAB_SLOT = 'group relative flex h-[34px] w-[148px] shrink-0 items-center'
const TAB_ACTIVE = 'border border-foreground/30 bg-state-active text-foreground'
const TAB_QUIET = 'text-foreground/70 hover:text-foreground'

export { RIGHT_TABS } from './tabs'
export type { RightTab, SidePanelTab } from './types'

interface SidePanelProps {
  open: boolean
  sheet: boolean
  tabs: SidePanelTab[]
  activeTab: string | null
  maximized: boolean
  browserSuspended: boolean
  cwd: string
  sessionId: string
  onSessionChanged: () => void
  allowedTabs?: RightTab[]
  onOpenTab: (id: RightTab) => void
  onOpenFile?: (path: string) => void
  onNewTab: () => void
  onSelectTab: (key: string) => void
  onCloseTab: (key: string) => void
  onHide: () => void
  onToggleMaximize: () => void
  onReorderTabs: (tabs: SidePanelTab[]) => void
}

function Pane({ active, children }: { active: boolean; children: ReactNode }): React.JSX.Element {
  return (
    <div className={cn(active ? 'h-full min-w-0 overflow-hidden' : 'hidden')}>{children}</div>
  )
}

function PaneFallback(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
      {t('panes.tabs.loading')}
    </div>
  )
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
  onOpenFile,
  onNewTab,
  onSelectTab,
  onCloseTab,
  onHide,
  onToggleMaximize,
  onReorderTabs
}: SidePanelProps): React.JSX.Element {
  const { t } = useTranslation()
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [dirtyTabs, setDirtyTabs] = useState<Record<string, boolean>>({})
  const [pendingClose, setPendingClose] = useState<{
    key: string
    title: string
    path?: string
  } | null>(null)
  const tabsRef = useRef<HTMLDivElement>(null)

  const setTitle = useCallback((key: string, title: string) => {
    setTitles((current) => (current[key] === title ? current : { ...current, [key]: title }))
  }, [])

  useEffect(() => {
    const container = tabsRef.current
    if (!container) return
    const active = container.querySelector<HTMLElement>('[data-active="true"]')
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (active && active === active.parentElement?.lastElementChild) {
      container
        .querySelector<HTMLElement>('button[data-new-tab]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }, [activeTab, open, tabs])

  const visibleTabs = RIGHT_TABS.filter(
    (tab) => !tab.hidden && (!allowedTabs || allowedTabs.includes(tab.id))
  )

  function tabMeta(kind: RightTab): (typeof RIGHT_TABS)[number] {
    return RIGHT_TABS.find((tab) => tab.id === kind) ?? RIGHT_TABS[0]
  }

  function requestClose(key: string, title: string, path?: string): void {
    if (dirtyTabs[key]) {
      setPendingClose({ key, title, path })
      return
    }
    if (path) clearDocumentDraft(path)
    onCloseTab(key)
  }

  function finishClose(discard: boolean): void {
    const pending = pendingClose
    if (!pending) return
    setPendingClose(null)
    if (!discard) return
    if (pending.path) clearDocumentDraft(pending.path)
    setDirtyTabs((current) => {
      const next = { ...current }
      delete next[pending.key]
      return next
    })
    onCloseTab(pending.key)
  }

  function setTabDirty(key: string, dirty: boolean): void {
    setDirtyTabs((current) =>
      current[key] === dirty ? current : { ...current, [key]: dirty }
    )
  }

  const activeKind = tabs.find((tab) => tab.key === activeTab)?.kind ?? null
  const activeTool = activeKind && activeKind !== 'new' ? activeKind : null

  const body = (
    <>
      <Tabs
        value={activeTab ?? ''}
        onValueChange={(value) => {
          if (value) onSelectTab(value)
        }}
        className="contents"
      >
        <div className="flex h-[58px] shrink-0 items-center border-b border-border bg-transparent pr-2 pl-2.5">
          <div
            ref={tabsRef}
            className="no-scrollbar flex min-w-0 flex-1 items-center overflow-x-auto overflow-y-hidden"
          >
            <TabsList variant="line" className="h-auto w-max shrink-0 items-center justify-start gap-0 rounded-none bg-transparent p-0">
              {tabs.map((tab, index) => {
                const active = activeTab === tab.key
                const isNew = tab.kind === 'new'
                const meta = tab.kind === 'new' ? null : tabMeta(tab.kind)
                const metaLabel = meta ? t(meta.labelKey) : ''
                const fallbackTitle = tab.instance
                  ? t('panes.tabs.instanceTitle', { name: metaLabel, number: tab.instance })
                  : metaLabel
                const title = isNew
                  ? t('panes.tabs.new')
                  : titles[tab.key] || tab.title || fallbackTitle
                const Icon = isNew ? CircleDot : meta!.icon
                const tooltip = isNew ? title : `${title} · ${metaLabel} (${meta!.shortcut})`
                return (
                  <Fragment key={tab.key}>
                    {index > 0 && tabs[index - 1].key !== activeTab && !active ? (
                      <span aria-hidden className="h-4 w-px shrink-0 bg-muted-foreground/40" />
                    ) : null}
                    <div
                      draggable
                      data-active={active}
                      onDragStart={(event) => {
                        setDragKey(tab.key)
                        event.dataTransfer.effectAllowed = 'move'
                      }}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault()
                        if (!dragKey || dragKey === tab.key) {
                          setDragKey(null)
                          return
                        }
                        const from = tabs.findIndex((item) => item.key === dragKey)
                        const to = tabs.findIndex((item) => item.key === tab.key)
                        if (from >= 0 && to >= 0) {
                          const next = [...tabs]
                          const [moved] = next.splice(from, 1)
                          next.splice(to, 0, moved)
                          onReorderTabs(next)
                        }
                        setDragKey(null)
                      }}
                      onDragEnd={() => setDragKey(null)}
                      className={cn(TAB_SLOT, dragKey === tab.key && 'opacity-45')}
                    >
                      <div className={cn(TAB_CAPSULE, active ? TAB_ACTIVE : TAB_QUIET)}>
                        <Hint label={tooltip} side="bottom">
                          <span className="flex h-full min-w-0 flex-1">
                            <TabsTrigger
                              value={tab.key}
                              className="h-full min-w-0 flex-1 justify-start gap-2 rounded-none border-0 bg-transparent px-0 py-0 text-inherit shadow-none outline-none after:hidden focus-visible:ring-0 focus-visible:outline-none data-[state=active]:border-0 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-transparent dark:data-[state=active]:bg-transparent"
                            >
                              <Icon className="shrink-0" />
                              <span className={cn('truncate text-[13px]', active ? 'font-semibold' : 'font-medium')}>
                                {title}
                              </span>
                            </TabsTrigger>
                          </span>
                        </Hint>
                        {active ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={t('panes.tabs.close', { name: title })}
                            className="ml-auto size-4 shrink-0 text-muted-foreground hover:bg-transparent hover:text-foreground"
                            onClick={() => requestClose(tab.key, title, tab.path)}
                          >
                            <X />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </Fragment>
                )
              })}
            </TabsList>

            <Hint label={t('panes.tabs.newTab')} side="bottom">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('panes.tabs.newTab')}
                data-new-tab
                className="ml-1 h-[34px] w-8 shrink-0 text-muted-foreground hover:bg-accent"
                onClick={onNewTab}
              >
                <Plus />
              </Button>
            </Hint>
          </div>

          <div className="ml-1 flex shrink-0 items-center gap-0.5 self-center">
            <Hint
              label={maximized ? t('panes.tabs.restoreShort') : t('panes.tabs.maximizeShort')}
              side="bottom"
            >
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={maximized ? t('panes.tabs.restore') : t('panes.tabs.maximize')}
                className="h-[30px] w-8 shrink-0 text-muted-foreground"
                onClick={onToggleMaximize}
              >
                {maximized ? <Minimize2 /> : <Maximize2 />}
              </Button>
            </Hint>
            <Hint label={t('panes.tabs.closeShort')} side="bottom">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('panes.tabs.closePanel')}
                className="h-[30px] w-8 shrink-0 text-muted-foreground"
                onClick={onHide}
              >
                <X />
              </Button>
            </Hint>
          </div>
        </div>
      </Tabs>

      <div className={activeTool ? 'relative min-h-0 min-w-0 flex-1 overflow-hidden' : 'hidden'}>
        {tabs.map((tab) => {
          if (tab.kind === 'new') return null
          const active = activeTab === tab.key
          return (
            <Pane key={tab.key} active={active}>
              {tab.kind === 'browser' ? (
                <Suspense fallback={<PaneFallback />}>
                  <BrowserPane
                    active={open && active}
                    suspended={browserSuspended}
                    agentControlled={tab.agentControlled}
                    onTitleChange={(title) => setTitle(tab.key, title)}
                  />
                </Suspense>
              ) : tab.kind === 'files' ? (
                <Suspense fallback={<PaneFallback />}>
                  <FilesExplorerPane root={cwd} onOpenFile={onOpenFile ?? (() => undefined)} />
                </Suspense>
              ) : tab.kind === 'plugin' ? (
                <Suspense fallback={<PaneFallback />}>
                  <PluginTabHost
                    pluginId={tab.pluginId ?? ''}
                    contributionId={tab.contributionId ?? ''}
                    input={tab.input ?? { type: 'plugin', contributionId: tab.contributionId ?? '' }}
                    onOpenFile={onOpenFile}
                    onTitleChange={(title) => setTitle(tab.key, title)}
                    onDirtyChange={(dirty) => setTabDirty(tab.key, dirty)}
                  />
                </Suspense>
              ) : tab.kind === 'changes' ? (
                <Suspense fallback={<PaneFallback />}>
                  <ChangesPane root={cwd} active={open && active} />
                </Suspense>
              ) : tab.kind === 'terminal' ? (
                <Suspense fallback={<PaneFallback />}>
                  <TerminalPane root={cwd} active={open && active} />
                </Suspense>
              ) : tab.kind === 'goal' ? (
                <Suspense fallback={<PaneFallback />}>
                  <GoalPane sessionId={sessionId} />
                </Suspense>
              ) : tab.kind === 'recap' ? (
                <Suspense fallback={<PaneFallback />}>
                  <RecapPane sessionId={sessionId} />
                </Suspense>
              ) : tab.kind === 'history' ? (
                <Suspense fallback={<PaneFallback />}>
                  <HistoryPane sessionId={sessionId} onChanged={onSessionChanged} />
                </Suspense>
              ) : tab.kind === 'subagents' ? (
                <Suspense fallback={<PaneFallback />}>
                  <SubagentsPane sessionId={sessionId} />
                </Suspense>
              ) : null}
            </Pane>
          )
        })}
      </div>

        {!activeTool ? <SidePanelEmpty tabs={visibleTabs} onOpenTab={onOpenTab} /> : null}
      <Dialog
        open={pendingClose !== null}
        onOpenChange={(next) => {
          if (!next) finishClose(false)
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{t('panes.tabs.unsavedTitle')}</DialogTitle>
            <DialogDescription>
              {t('panes.tabs.unsavedDescription', {
                name: pendingClose?.title ?? ''
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => finishClose(false)}>
              {t('panes.tabs.keepEditing')}
            </Button>
            <Button variant="destructive" onClick={() => finishClose(true)}>
              {t('panes.tabs.discardClose')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
          className="gap-0 overflow-hidden rounded-2xl border border-border bg-surface p-0 shadow-2xl data-open:animate-none data-closed:animate-none data-[side=right]:inset-y-auto data-[side=right]:top-11 data-[side=right]:right-2 data-[side=right]:bottom-2 data-[side=right]:h-auto data-[side=right]:w-[min(520px,calc(100vw-1rem))] data-[side=right]:sm:max-w-[520px]"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{t('panes.tabs.sidePanel')}</SheetTitle>
            <SheetDescription>{t('panes.tabs.sidePanelDescription')}</SheetDescription>
          </SheetHeader>
          {body}
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <aside
      aria-label={t('panes.tabs.sidePanel')}
      className={cn(
        !open
          ? 'hidden'
          : maximized
            ? 'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-transparent'
            : 'flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-transparent'
      )}
    >
      {body}
    </aside>
  )
}
