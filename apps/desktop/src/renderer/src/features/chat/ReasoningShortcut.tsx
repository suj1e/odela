import { useSettings } from '@/features/settings/SettingsContext'
import type { WorkspaceSnapshot } from '@shared/protocol'
import { useReasoningShortcut } from './useReasoningShortcut'

export function ReasoningShortcut({
  sessionId,
  capabilities
}: {
  sessionId: string
  capabilities: WorkspaceSnapshot['capabilities']
}): null {
  const { settings } = useSettings()
  const controls = capabilities?.runtimeControls as string[] | undefined
  const enabled = controls?.includes('cycle-thinking') ?? capabilities?.runtimeControl === true
  useReasoningShortcut({
    sessionId,
    enabled,
    shortcut: settings.reasoningShortcut
  })
  return null
}
