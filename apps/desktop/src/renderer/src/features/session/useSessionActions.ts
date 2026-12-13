import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { SessionSummary } from '@shared/ipc'
import { projectName } from '@/lib/project-name'

export function useSessionActions({
  sessions,
  setSessions,
  activeSession,
  setActiveSession,
  refreshSessions
}: {
  sessions: SessionSummary[]
  setSessions: React.Dispatch<React.SetStateAction<SessionSummary[]>>
  activeSession: SessionSummary | null
  setActiveSession: React.Dispatch<React.SetStateAction<SessionSummary | null>>
  refreshSessions: () => Promise<void>
}): {
  renameOpen: boolean
  renameValue: string
  removeTarget: SessionSummary | null
  removeOpen: boolean
  removeProject: string | null
  removeProjectOpen: boolean
  newSessionOpen: boolean
  newSessionCwd: string
  detailsTarget: SessionSummary | null
  detailsOpen: boolean
  exportingSessionId: string | null
  removeProjectName: string
  removeProjectCount: number
  setRenameOpen: (open: boolean) => void
  setDetailsOpen: (open: boolean) => void
  setRenameValue: (value: string) => void
  setRemoveOpen: (open: boolean) => void
  setRemoveProjectOpen: (open: boolean) => void
  setNewSessionOpen: (open: boolean) => void
  openRename: (session: SessionSummary) => void
  openRemove: (session: SessionSummary) => void
  openRemoveProject: (cwd: string) => void
  openNewSession: (cwd?: string) => void
  openDetails: (session: SessionSummary) => void
  exportSession: (session: SessionSummary) => Promise<void>
  copyLastReply: (session: SessionSummary) => Promise<void>
  renameSession: () => Promise<void>
  forkSession: (session: SessionSummary) => Promise<void>
  removeSession: () => Promise<void>
  removeProjectFolder: () => Promise<void>
} {
  const { t } = useTranslation()
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [removeTarget, setRemoveTarget] = useState<SessionSummary | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  const [removeProject, setRemoveProject] = useState<string | null>(null)
  const [removeProjectOpen, setRemoveProjectOpen] = useState(false)
  const [newSessionOpen, setNewSessionOpen] = useState(false)
  const [newSessionCwd, setNewSessionCwd] = useState('')
  const [detailsTarget, setDetailsTarget] = useState<SessionSummary | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [exportingSessionId, setExportingSessionId] = useState<string | null>(null)
  const exportingRef = useRef(false)

  const openRename = useCallback(
    (session: SessionSummary): void => {
      setActiveSession(session)
      setRenameValue(session.title ?? '')
      setRenameOpen(true)
    },
    [setActiveSession]
  )

  const openRemove = useCallback((session: SessionSummary): void => {
    setRemoveTarget(session)
    setRemoveOpen(true)
  }, [])

  const openRemoveProject = useCallback((cwd: string): void => {
    setRemoveProject(cwd)
    setRemoveProjectOpen(true)
  }, [])

  const openNewSession = useCallback((cwd = ''): void => {
    setNewSessionCwd(cwd)
    setNewSessionOpen(true)
  }, [])

  const openDetails = useCallback((session: SessionSummary): void => {
    setDetailsTarget(session)
    setDetailsOpen(true)
  }, [])

  async function exportSession(session: SessionSummary): Promise<void> {
    if (exportingRef.current) return
    exportingRef.current = true
    setExportingSessionId(session.id)
    try {
      const result = await window.odela.core.exportSession(
        session.id,
        session.title || session.cwd
      )
      if (result.canceled || !result.path) return
      const path = result.path
      toast.success(t('session.export.success'), {
        description: path,
        action: {
          label: t('session.export.open'),
          onClick: () => {
            void window.odela.files.openPath(path).catch(() => undefined)
          }
        },
        cancel: {
          label: t('session.export.showInFolder'),
          onClick: () => {
            void window.odela.files.revealPath(path).catch(() => undefined)
          }
        }
      })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('session.export.failed'))
    } finally {
      exportingRef.current = false
      setExportingSessionId(null)
    }
  }

  async function copyLastReply(session: SessionSummary): Promise<void> {
    try {
      const data = await window.odela.core.sessionQuery(session.id, 'last-assistant-text')
      const text = typeof data.text === 'string' ? data.text : ''
      if (!text.trim()) {
        toast.info(t('session.copyLastReply.empty'))
        return
      }
      await navigator.clipboard.writeText(text)
      toast.success(t('session.copyLastReply.copied'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('session.copyLastReply.failed'))
    }
  }

  async function renameSession(): Promise<void> {
    if (!activeSession || !renameValue.trim()) return
    try {
      await window.odela.core.rename(activeSession.id, renameValue.trim())
      setRenameOpen(false)
      await refreshSessions()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('shell.toast.renameFailed'))
    }
  }

  async function forkSession(session: SessionSummary): Promise<void> {
    try {
      await window.odela.core.fork(session.id)
      await refreshSessions()
      toast.success(t('shell.session.forked'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('shell.toast.forkFailed'))
    }
  }

  async function removeSession(): Promise<void> {
    if (!removeTarget) return
    try {
      const removedId = removeTarget.id
      const remaining = sessions.filter((session) => session.id !== removedId)
      await window.odela.core.deleteSession(removedId)
      setRemoveOpen(false)
      setRemoveTarget(null)
      if (activeSession?.id === removedId) setActiveSession(remaining[0] ?? null)
      setSessions(remaining)
      await refreshSessions()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('shell.toast.removeFailed'))
    }
  }

  async function removeProjectFolder(): Promise<void> {
    if (!removeProject) return
    const targets = sessions.filter((session) => session.cwd === removeProject)
    try {
      await Promise.all(targets.map((session) => window.odela.core.deleteSession(session.id)))
      if (activeSession?.cwd === removeProject) setActiveSession(null)
      setRemoveProjectOpen(false)
      setRemoveProject(null)
      await refreshSessions()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('shell.toast.removeFolderFailed'))
    }
  }

  return {
    renameOpen,
    renameValue,
    removeTarget,
    removeOpen,
    removeProject,
    removeProjectOpen,
    newSessionOpen,
    newSessionCwd,
    detailsTarget,
    detailsOpen,
    exportingSessionId,
    removeProjectName: removeProject ? projectName(removeProject) : t('shell.projectFallback'),
    removeProjectCount: sessions.filter((session) => session.cwd === removeProject).length,
    setRenameOpen,
    setDetailsOpen,
    setRenameValue,
    setRemoveOpen,
    setRemoveProjectOpen,
    setNewSessionOpen,
    openRename,
    openRemove,
    openRemoveProject,
    openNewSession,
    openDetails,
    exportSession,
    copyLastReply,
    renameSession,
    forkSession,
    removeSession,
    removeProjectFolder
  }
}
