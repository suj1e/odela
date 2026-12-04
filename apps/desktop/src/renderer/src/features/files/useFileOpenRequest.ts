import { useCallback, useEffect, useRef, useState } from 'react'
import type { FilesOpenRequest } from './open-request'

interface FileOpenRequestResult {
  fileOpenRequest: FilesOpenRequest | null
  openFile: (path: string) => void
  clearFileOpenRequest: (token: number) => void
}

export function useFileOpenRequest(
  cwd: string | undefined,
  sessionId: string | undefined,
  openFilesTab: () => void
): FileOpenRequestResult {
  const [fileOpenRequest, setFileOpenRequest] = useState<FilesOpenRequest | null>(null)
  const token = useRef(0)

  useEffect(() => {
    setFileOpenRequest(null)
  }, [sessionId])

  const openFile = useCallback(
    (path: string): void => {
      if (!cwd || !path) return
      setFileOpenRequest({ root: cwd, path, token: ++token.current })
      openFilesTab()
    },
    [cwd, openFilesTab]
  )

  const clearFileOpenRequest = useCallback((requestToken: number): void => {
    setFileOpenRequest((current) =>
      current?.token === requestToken ? null : current
    )
  }, [])

  return { fileOpenRequest, openFile, clearFileOpenRequest }
}
