import { useCallback } from 'react'

interface FileOpenResult {
  openFile: (path: string) => void
}

export function useFileOpenRequest(
  cwd: string | undefined,
  onResolvedFile: (path: string) => void
): FileOpenResult {
  const openFile = useCallback(
    (path: string): void => {
      if (!path) return
      void window.odela.files
        .resolveDocument(cwd ?? '', path)
        .then((target) => {
          if (target) onResolvedFile(target)
        })
        .catch(() => undefined)
    },
    [cwd, onResolvedFile]
  )

  return { openFile }
}
