import { app } from 'electron'
import type { ControlPane } from '../../shared/protocol'
import type { ControlHandlers } from './server'
import { ControlError } from './server'

const PANES: ControlPane[] = [
  { id: 'chat', kind: 'chat', title: 'Chat', focused: true, visible: true },
  { id: 'browser', kind: 'browser', title: 'Browser', focused: false, visible: false },
  { id: 'files', kind: 'files', title: 'Files', focused: false, visible: false },
  { id: 'terminal', kind: 'terminal', title: 'Terminal', focused: false, visible: false },
  { id: 'subagents', kind: 'subagents', title: 'Subagents', focused: false, visible: false }
]

export class DesktopControl implements ControlHandlers {
  async dispatch(command: string): Promise<Record<string, unknown>> {
    if (command === 'status') {
      return {
        app: { running: true, version: app.getVersion() },
        panes: PANES,
        sessions: []
      }
    }

    if (command === 'pane.list') {
      return { panes: PANES }
    }

    throw new ControlError('unsupported', `unsupported command ${command}`)
  }
}
