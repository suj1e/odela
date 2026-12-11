import type { ComponentProps, ReactNode } from 'react'
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup
} from '@/components/ui/resizable'
import { useFullscreen } from '@/features/shell/useFullscreen'

type PanelRef = ComponentProps<typeof ResizablePanel>['panelRef']

const DARWIN = 'darwin'
const SPLIT_HANDLE =
  'w-px shrink-0 bg-[var(--app-divider)] hover:bg-[var(--foreground)]/20 active:bg-[var(--foreground)]/25'

export function WorkspaceLayout({
  sidebarOpen,
  rightOpen,
  rightMaximized,
  sidebarPanelRef,
  chatPanelRef,
  rightPanelRef,
  sidebarTopBar,
  workspaceTopBar,
  sidebar,
  chat,
  right
}: {
  sidebarOpen: boolean
  rightOpen: boolean
  rightMaximized: boolean
  sidebarPanelRef: PanelRef
  chatPanelRef: PanelRef
  rightPanelRef: PanelRef
  sidebarTopBar: ReactNode
  workspaceTopBar: ReactNode
  sidebar: ReactNode
  chat: ReactNode
  right: ReactNode
}): React.JSX.Element {
  const fullscreen = useFullscreen()
  const railWidth = window.odela.platform === DARWIN && !fullscreen ? 120 : 76

  const panels = (
    <ResizablePanelGroup orientation="horizontal" className="h-full min-h-0 min-w-0">
      <ResizablePanel
        id="chat"
        panelRef={chatPanelRef}
        defaultSize="60"
        minSize={rightMaximized ? 0 : 360}
        collapsible
        collapsedSize={0}
      >
        {chat}
      </ResizablePanel>

      {rightOpen ? (
        <>
          <ResizableHandle className={SPLIT_HANDLE} />
          <ResizablePanel
            id="right"
            panelRef={rightPanelRef}
            defaultSize="40"
            minSize={360}
            maxSize={rightMaximized ? '100' : '70'}
          >
            {right}
          </ResizablePanel>
        </>
      ) : null}
    </ResizablePanelGroup>
  )

  const workspace = (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      {workspaceTopBar}
      <div className="flex min-h-0 flex-1 overflow-hidden">{panels}</div>
    </div>
  )

  if (!sidebarOpen) {
    return (
      <main className="app-workspace-surface flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="relative flex h-11 w-full shrink-0 after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-[var(--app-divider)] after:content-['']">
          <div className="flex shrink-0 items-stretch" style={{ width: railWidth }}>
            {sidebarTopBar}
          </div>
          <div className="flex min-w-0 flex-1 flex-col">{workspaceTopBar}</div>
        </div>
        <div className="flex min-h-0 flex-1 overflow-hidden">{panels}</div>
      </main>
    )
  }

  return (
    <main className="app-workspace-surface flex min-h-0 flex-1 overflow-hidden">
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 min-w-0 flex-1">
        <ResizablePanel
          id="sidebar"
          panelRef={sidebarPanelRef}
          defaultSize="16"
          minSize={220}
          maxSize={360}
        >
          <div className="app-sidebar-surface flex h-full min-h-0 flex-col overflow-hidden">
            {sidebarTopBar}
            <div className="min-h-0 flex-1 overflow-hidden">{sidebar}</div>
          </div>
        </ResizablePanel>
        <ResizableHandle className={SPLIT_HANDLE} />
        <ResizablePanel id="workspace" defaultSize="84" minSize={0}>
          {workspace}
        </ResizablePanel>
      </ResizablePanelGroup>
    </main>
  )
}
