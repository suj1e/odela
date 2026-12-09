import { useEffect, useState, type RefObject } from 'react'
import { toast } from 'sonner'
import type { ChatComposerHandle } from './ChatComposer'

export interface HostUiState {
  statuses: Record<string, string>
  widgets: Record<string, { lines: string[]; placement: 'aboveEditor' | 'belowEditor' }>
}

export function useHostUi(
  sessionId: string,
  composerRef: RefObject<ChatComposerHandle | null>
): HostUiState {
  const [hostUi, setHostUi] = useState<HostUiState>({ statuses: {}, widgets: {} })

  useEffect(() => {
    document.title = 'odela'
    setHostUi({ statuses: {}, widgets: {} })
    return window.odela.core.onEvent((event) => {
      if (event.type !== 'ui.host' || event.sessionId !== sessionId) return
      if (event.method === 'notify') {
        if (!event.message) return
        const notify =
          event.level === 'error' ? toast.error : event.level === 'warning' ? toast.warning : toast.info
        notify(event.message)
        return
      }
      if (event.method === 'setStatus') {
        const statusKey = event.statusKey
        if (!statusKey) return
        setHostUi((current) => {
          const statuses = { ...current.statuses }
          if (event.statusText) statuses[statusKey] = event.statusText
          else delete statuses[statusKey]
          return { ...current, statuses }
        })
        return
      }
      if (event.method === 'setWidget') {
        const widgetKey = event.widgetKey
        if (!widgetKey || widgetKey === 'subagent-async') return
        setHostUi((current) => {
          const widgets = { ...current.widgets }
          if (event.widgetLines?.length) {
            widgets[widgetKey] = {
              lines: event.widgetLines,
              placement: event.widgetPlacement === 'belowEditor' ? 'belowEditor' : 'aboveEditor'
            }
          } else {
            delete widgets[widgetKey]
          }
          return { ...current, widgets }
        })
        return
      }
      if (event.method === 'setTitle') {
        if (event.title) document.title = event.title
        return
      }
      if (event.method === 'set_editor_text' && event.text) {
        composerRef.current?.setDraft(event.text)
      }
    })
  }, [composerRef, sessionId])

  return hostUi
}
