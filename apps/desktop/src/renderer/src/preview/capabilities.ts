import type { WorkspaceSnapshot } from '@shared/protocol'

export const previewCapabilities: NonNullable<WorkspaceSnapshot['capabilities']> = {
  commands: true,
  commandOutput: false,
  queue: true,
  steer: true,
  followUp: true,
  queueRemove: false,
  queuePromote: false,
  queueClear: true,
  sessionTree: true,
  branch: false,
  fork: true,
  goals: false,
  btw: false,
  auth: false,
  modelPicker: true,
  wordPrediction: false,
  hostTools: false,
  resume: true,
  compaction: true,
  liveVoice: false,
  dictation: false,
  runtimeControl: true,
  runtimeControls: ['abort-retry', 'cycle-thinking'],
  shell: true
}
