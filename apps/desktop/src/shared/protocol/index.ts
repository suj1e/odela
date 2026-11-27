import type { components as ControlComponents } from './control'
import type { components as WorkspaceComponents } from './workspace'

export type WorkspaceCommand = WorkspaceComponents['schemas']['Command']
export type WorkspaceEvent = WorkspaceComponents['schemas']['Event']
export type WorkspaceResponse = WorkspaceComponents['schemas']['response']
export type WorkspaceSnapshot = WorkspaceComponents['schemas']['session-snapshot']
export type WorkspaceSession = WorkspaceComponents['schemas']['session']

export type ControlCommandName = ControlComponents['schemas']['control-command-name']
export type ControlRequest = ControlComponents['schemas']['control-request']
export type ControlResponse = ControlComponents['schemas']['control-response']
export type ControlStatusResult = ControlComponents['schemas']['ControlStatusResult']
export type ControlPane = ControlComponents['schemas']['ControlPane']
export type ControlError = ControlComponents['schemas']['control-error']
export type SkillsManifest = ControlComponents['schemas']['skills-manifest']
