import { useEffect, useState } from 'react'

export function useComposerPrediction({
  canPredict,
  draft,
  loading,
  running,
  sending,
  sessionId
}: {
  canPredict: boolean
  draft: string
  loading: boolean
  running: boolean
  sending: boolean
  sessionId: string
}): { prediction: string; clearPrediction: () => void } {
  const [prediction, setPrediction] = useState('')

  useEffect(() => {
    if (!canPredict || running || loading || sending || !draft.trim() || draft.startsWith('/')) {
      setPrediction('')
      return
    }
    let active = true
    const timer = setTimeout(() => {
      void window.odela.core
        .predictWord(sessionId, draft, draft.length)
        .then((suffix) => {
          if (active) setPrediction(suffix)
        })
        .catch(() => {
          if (active) setPrediction('')
        })
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [canPredict, draft, loading, running, sending, sessionId])

  return { prediction, clearPrediction: () => setPrediction('') }
}
