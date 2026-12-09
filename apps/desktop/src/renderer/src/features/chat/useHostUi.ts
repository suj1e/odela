import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { WorkspaceSnapshot } from '@shared/protocol'
import type { ChatComposerHandle } from './ChatComposer'

export interface HostWidget {
  lines: string[]
  placement: 'aboveEditor' | 'belowEditor'
}

export interface HostUiState {
  title?: string
  statuses: Record<string, string>
  widgets: Record<string, HostWidget>
}

export interface HostUiController extends HostUiState {
  editorSuggestion: string | null
  editorUndo: string | null
  applyEditorSuggestion: () => void
  dismissEditorSuggestion: () => void
  undoEditorSuggestion: () => void
}

type SnapshotHostUi = NonNullable<WorkspaceSnapshot['hostUi']>

function fromSnapshot(snapshot: SnapshotHostUi | undefined): HostUiState {
  const statuses: Record<string, string> = {}
  for (const [key, value] of Object.entries(snapshot?.statuses ?? {})) statuses[key] = value
  const widgets: Record<string, HostWidget> = {}
  for (const [key, widget] of Object.entries(snapshot?.widgets ?? {})) {
    widgets[key] = {
      lines: [...widget.lines],
      placement: widget.placement === 'belowEditor' ? 'belowEditor' : 'aboveEditor'
    }
  }
  return { title: snapshot?.title, statuses, widgets }
}

function emptyHostUi(): HostUiState {
  return { statuses: {}, widgets: {} }
}

export function useHostUi(
  sessionId: string,
  composerRef: RefObject<ChatComposerHandle | null>,
  snapshot: SnapshotHostUi | undefined,
  snapshotSeq: number,
  onTitleChange?: (title: string | undefined) => void
): HostUiController {
  const [hostUi, setHostUi] = useState<HostUiState>(emptyHostUi)
  const [editorSuggestion, setEditorSuggestion] = useState<string | null>(null)
  const [editorUndo, setEditorUndo] = useState<string | null>(null)
  const lastEventSeq = useRef(0)
  const lastSnapshotSeq = useRef(-1)
  const titleChangeRef = useRef(onTitleChange)
  titleChangeRef.current = onTitleChange

  const publishTitle = useCallback((title: string | undefined) => {
    document.title = title || 'odela'
    titleChangeRef.current?.(title)
  }, [])

  useEffect(() => {
    lastEventSeq.current = 0
    lastSnapshotSeq.current = -1
    setHostUi(emptyHostUi())
    setEditorSuggestion(null)
    setEditorUndo(null)
    publishTitle(undefined)
    return () => publishTitle(undefined)
  }, [publishTitle, sessionId])

  useEffect(() => {
    if (snapshotSeq < 0) return
    if (snapshotSeq < lastEventSeq.current) return
    if (snapshotSeq <= lastSnapshotSeq.current) return
    lastSnapshotSeq.current = snapshotSeq
    const next = fromSnapshot(snapshot)
    setHostUi(next)
    publishTitle(next.title)
  }, [publishTitle, snapshot, snapshotSeq])

  useEffect(
    () =>
      window.odela.core.onEvent((event) => {
        if (event.sessionId !== sessionId) return
        if (event.type === 'session.updated') {
          if (typeof event.title === 'string') {
            setHostUi((current) => {
              if (current.title === undefined) return current
              return { ...current, title: undefined }
            })
            publishTitle(undefined)
          }
          return
        }
        if (event.type !== 'ui.host') return
        lastEventSeq.current = Math.max(lastEventSeq.current, event.seq)
        if (event.method === 'notify') {
          // The main process owns host notifications: they go to the
          // notification center and the system notification when unfocused.
          // Do not also render a top-center toast.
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
          const title = event.title || undefined
          setHostUi((current) => ({ ...current, title }))
          publishTitle(title)
          return
        }
        if (event.method === 'set_editor_text') {
          const text = event.text
          if (!text) return
          const currentDraft = composerRef.current?.getDraft() ?? ''
          if (!currentDraft.trim()) {
            composerRef.current?.setDraft(text)
            setEditorSuggestion(null)
          } else {
            setEditorSuggestion(text)
          }
        }
      }),
    [composerRef, publishTitle, sessionId]
  )

  const applyEditorSuggestion = useCallback(() => {
    if (!editorSuggestion) return
    const previous = composerRef.current?.getDraft() ?? ''
    composerRef.current?.replaceDraft(editorSuggestion)
    setEditorUndo(previous)
    setEditorSuggestion(null)
  }, [composerRef, editorSuggestion])

  const dismissEditorSuggestion = useCallback(() => setEditorSuggestion(null), [])

  const undoEditorSuggestion = useCallback(() => {
    if (editorUndo === null) return
    composerRef.current?.replaceDraft(editorUndo)
    setEditorUndo(null)
  }, [composerRef, editorUndo])

  return {
    ...hostUi,
    editorSuggestion,
    editorUndo,
    applyEditorSuggestion,
    dismissEditorSuggestion,
    undoEditorSuggestion
  }
}
