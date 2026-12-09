import type { ComponentProps } from 'react'
import type { SessionSummary } from '@shared/ipc'
import { AppToaster } from './AppToaster'
import { NewSessionDialog } from '@/features/session/NewSessionDialog'
import { RemoveSessionDialog } from '@/features/session/RemoveSessionDialog'
import { RenameSessionDialog } from '@/features/session/RenameSessionDialog'
import { SessionDetailsDialog } from '@/features/session/SessionDetailsDialog'
import { RemoveProjectDialog } from '@/features/sidebar/RemoveProjectDialog'
import { SettingsDialog } from '@/features/settings/SettingsDialog'
import { UpdateDialog } from '@/features/updater/UpdateDialog'

type UpdateState = ComponentProps<typeof UpdateDialog>['state']

export function AppDialogs({
  removeOpen,
  removeTarget,
  onRemoveOpenChange,
  onRemove,
  newSessionOpen,
  newSessionCwd,
  onNewSessionOpenChange,
  onSessionCreated,
  removeProjectOpen,
  removeProjectName,
  removeProjectCount,
  onRemoveProjectOpenChange,
  onRemoveProject,
  renameOpen,
  renameValue,
  onRenameOpenChange,
  onRenameValueChange,
  onRenameSave,
  detailsOpen,
  detailsTarget,
  exportingSessionId,
  onDetailsOpenChange,
  onDetailsExport,
  onDetailsCopyLastReply,
  settingsOpen,
  version,
  sessionId,
  onSettingsOpenChange,
  onReplayOnboarding,
  updaterOpen,
  updaterState,
  onUpdaterOpenChange,
  onUpdaterConfirm,
  onUpdaterRetry,
  onManualDownload
}: {
  removeOpen: boolean
  removeTarget: SessionSummary | null
  onRemoveOpenChange: (open: boolean) => void
  onRemove: () => void
  newSessionOpen: boolean
  newSessionCwd: string
  onNewSessionOpenChange: (open: boolean) => void
  onSessionCreated: (session: SessionSummary) => void
  removeProjectOpen: boolean
  removeProjectName: string
  removeProjectCount: number
  onRemoveProjectOpenChange: (open: boolean) => void
  onRemoveProject: () => void
  renameOpen: boolean
  renameValue: string
  onRenameOpenChange: (open: boolean) => void
  onRenameValueChange: (value: string) => void
  onRenameSave: () => void
  detailsOpen: boolean
  detailsTarget: SessionSummary | null
  exportingSessionId: string | null
  onDetailsOpenChange: (open: boolean) => void
  onDetailsExport: () => void
  onDetailsCopyLastReply: () => void
  settingsOpen: boolean
  version: string
  sessionId: string | undefined
  onSettingsOpenChange: (open: boolean) => void
  onReplayOnboarding: () => void
  updaterOpen: boolean
  updaterState: UpdateState
  onUpdaterOpenChange: (open: boolean) => void
  onUpdaterConfirm: () => void
  onUpdaterRetry: () => void
  onManualDownload: () => void
}): React.JSX.Element {
  return (
    <>
      <RemoveSessionDialog
        open={removeOpen}
        session={removeTarget}
        onOpenChange={onRemoveOpenChange}
        onRemove={onRemove}
      />
      <NewSessionDialog
        key={newSessionCwd}
        open={newSessionOpen}
        onOpenChange={onNewSessionOpenChange}
        defaultCwd={newSessionCwd}
        onCreated={onSessionCreated}
      />
      <RemoveProjectDialog
        open={removeProjectOpen}
        name={removeProjectName}
        count={removeProjectCount}
        onOpenChange={onRemoveProjectOpenChange}
        onRemove={onRemoveProject}
      />
      <RenameSessionDialog
        open={renameOpen}
        onOpenChange={onRenameOpenChange}
        value={renameValue}
        onValueChange={onRenameValueChange}
        onSave={onRenameSave}
      />
      <SessionDetailsDialog
        open={detailsOpen}
        session={detailsTarget}
        exporting={detailsTarget !== null && exportingSessionId === detailsTarget.id}
        onOpenChange={onDetailsOpenChange}
        onExport={onDetailsExport}
        onCopyLastReply={onDetailsCopyLastReply}
      />
      <AppToaster />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={onSettingsOpenChange}
        version={version}
        sessionId={sessionId}
        onReplayOnboarding={onReplayOnboarding}
      />
      <UpdateDialog
        open={updaterOpen}
        onOpenChange={onUpdaterOpenChange}
        state={updaterState}
        onConfirm={onUpdaterConfirm}
        onRetry={onUpdaterRetry}
        onManualDownload={onManualDownload}
      />
    </>
  )
}
