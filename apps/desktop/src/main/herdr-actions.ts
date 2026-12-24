import type { HerdrCommandResult } from './herdr-cli'
import {
  parseHerdrSpaceLayout,
  parseSpaceNewOutput,
  type HerdrLayoutState,
} from './herdr-layout'

export type HerdrRun = (args: readonly string[]) => Promise<HerdrCommandResult>

export async function readHerdrLayout(run: HerdrRun): Promise<HerdrLayoutState | null | 'invalid'> {
  const result = await run(['ls'])
  if (!result.ok) return null
  return parseHerdrSpaceLayout(result.stdout) ?? 'invalid'
}

export async function keepHerdrTerminal(run: HerdrRun, ref: string): Promise<boolean> {
  const result = await run(['do', 'terminal.keep', '--terminal', ref, '--place', 'tab'])
  return result.ok
}

export async function parkHerdrTerminal(run: HerdrRun, ref: string): Promise<boolean> {
  const result = await run(['do', 'terminal.park', '--terminal', ref])
  return result.ok
}

/** 官方 space.new 创建专用 space（focus false 不切换显示），并返回创建的首个 shell tab。 */
export async function createHerdrBotsSpace(
  run: HerdrRun,
  spaceName: string,
  workspaceRoot: string,
): Promise<{ spaceId: string; initialTabId?: string } | null> {
  const result = await run([
    'do',
    'space.new',
    '--name',
    spaceName,
    '--folder',
    workspaceRoot,
    '--focus',
    'false',
  ])
  if (!result.ok) return null
  const parsed = parseSpaceNewOutput(result.stdout)
  if (!parsed) return null
  if (parsed.initialTabId) return parsed
  const after = await readHerdrLayout(run)
  if (after && after !== 'invalid') {
    const space = after.spaces.find((item) => item.id === parsed.spaceId)
    const firstTab = space?.tabs[0]?.id
    if (firstTab) return { spaceId: parsed.spaceId, initialTabId: firstTab }
  }
  return parsed
}

export interface RestoreViewInput {
  viewMayChange: boolean
  selectedTarget: boolean
  originalSpaceId: string | null
  originalTabId: string | null
  targetSpaceId: string | null
}

/** 恢复操作前的显示 space/tab；返回是否恢复失败。 */
export async function restoreHerdrView(run: HerdrRun, input: RestoreViewInput): Promise<boolean> {
  if (!input.viewMayChange || !input.originalSpaceId) return false
  if (input.selectedTarget) {
    const restoredSpace = await run(['do', 'space.select', '--id', input.originalSpaceId])
    if (!restoredSpace.ok) return true
  }
  const restoreTab =
    input.originalTabId &&
    (input.selectedTarget || input.originalSpaceId === input.targetSpaceId)
  if (restoreTab) {
    const restoredTab = await run(['do', 'tab.select', '--id', input.originalTabId!])
    if (!restoredTab.ok) return true
  }
  return false
}
