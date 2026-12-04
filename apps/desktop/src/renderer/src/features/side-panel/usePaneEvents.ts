import { useEffect } from 'react'
import type { RightTab } from './types'

interface PaneEventsOptions {
  focusOrOpenTab: (kind: RightTab, agent?: boolean) => void
  openFile: (path: string) => void
  hideRightPanel: () => void
}

export function usePaneEvents({
  focusOrOpenTab,
  openFile,
  hideRightPanel
}: PaneEventsOptions): void {
  useEffect(() => {
    const offOpen = window.odela.pane.onOpen((event) => {
      if (event.pane === 'chat') return
      if (event.pane === 'files' && event.path) {
        openFile(event.path)
        return
      }
      focusOrOpenTab(event.pane, true)
    })
    const offClose = window.odela.pane.onClose((event) => {
      if (event.pane === 'chat') return
      hideRightPanel()
    })
    return () => {
      offOpen()
      offClose()
    }
  }, [focusOrOpenTab, hideRightPanel, openFile])
}
