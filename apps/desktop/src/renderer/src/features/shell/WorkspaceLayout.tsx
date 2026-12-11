import type { ComponentProps, ReactNode } from 'react'
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup
} from '@/components/ui/resizable'

type PanelRef = ComponentProps<typeof ResizablePanel>['panelRef']
type PanelResize = NonNullable<ComponentProps<typeof ResizablePanel>['onResize']>

export function WorkspaceLayout({
  sidebarOpen,
  rightOpen,
  rightMaximized,
  sidebarPanelRef,
  chatPanelRef,
  rightPanelRef,
  onSidebarResize,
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
  onSidebarResize: PanelResize
  sidebar: ReactNode
  chat: ReactNode
  right: ReactNode
}): React.JSX.Element {
  return (
    <main className="app-workspace-surface flex min-h-0 flex-1 overflow-hidden">
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 min-w-0 flex-1">
        {sidebarOpen ? (
          <>
            <ResizablePanel
              id="sidebar"
              panelRef={sidebarPanelRef}
              defaultSize="16"
              minSize={220}
              maxSize={360}
              onResize={onSidebarResize}
            >
              {sidebar}
            </ResizablePanel>
            <ResizableHandle className="w-px shrink-0 !bg-transparent hover:!bg-[var(--app-glass-border)] active:!bg-[var(--app-glass-border)]" />
          </>
        ) : null}

        <ResizablePanel id="workspace" defaultSize="84" minSize={0}>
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
                <ResizableHandle className="w-px shrink-0 !bg-transparent hover:!bg-[var(--app-glass-border)] active:!bg-[var(--app-glass-border)]" />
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
        </ResizablePanel>
      </ResizablePanelGroup>
    </main>
  )
}
