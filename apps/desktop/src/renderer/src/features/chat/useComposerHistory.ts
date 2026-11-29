import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'

export function useComposerHistory({
  draft,
  history,
  onRecall,
  sessionId,
  setDraft,
  textareaRef
}: {
  draft: string
  history: string[]
  onRecall: () => void
  sessionId: string
  setDraft: Dispatch<SetStateAction<string>>
  textareaRef: RefObject<HTMLTextAreaElement | null>
}): {
  historyIndex: number
  recall: (direction: -1 | 1) => boolean
  reset: () => void
} {
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [storedDraft, setStoredDraft] = useState('')

  useEffect(() => {
    setHistoryIndex(-1)
    setStoredDraft('')
  }, [sessionId])

  function applyHistoryDraft(value: string): void {
    onRecall()
    setDraft(value)
    requestAnimationFrame(() => {
      const textarea = textareaRef.current
      textarea?.focus()
      textarea?.setSelectionRange(value.length, value.length)
    })
  }

  function recall(direction: -1 | 1): boolean {
    if (history.length === 0) return false
    if (direction === -1) {
      const next = historyIndex < 0 ? 0 : historyIndex + 1
      if (next >= history.length) return false
      if (historyIndex < 0) setStoredDraft(draft)
      setHistoryIndex(next)
      applyHistoryDraft(history[next] ?? '')
      return true
    }
    if (historyIndex < 0) return false
    const next = historyIndex - 1
    if (next < 0) {
      setHistoryIndex(-1)
      applyHistoryDraft(storedDraft)
    } else {
      setHistoryIndex(next)
      applyHistoryDraft(history[next] ?? '')
    }
    return true
  }

  function reset(): void {
    setHistoryIndex(-1)
    setStoredDraft('')
  }

  return { historyIndex, recall, reset }
}
