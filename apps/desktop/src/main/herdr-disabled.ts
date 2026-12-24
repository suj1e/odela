import { HERDR_BOTS_SPACE_NAME } from '@shared/herdr'
import type { Bot } from '@shared/protocol'
import {
  parkHerdrTerminal,
  readHerdrLayout,
  type HerdrRun,
} from './herdr-actions'
import { findBotsSpace, findBotsSpaceTerminals } from './herdr-layout'

export interface DisabledHerdrDeps {
  run: HerdrRun
  getBots: () => Promise<Bot[]>
  getWorkspaceRoot: () => Promise<string>
  owned: Set<string>
}

export interface DisabledHerdrResult {
  state: 'disabled' | 'error'
  message: string
}

const DISABLED_MESSAGE = '已关闭：不在 herdr-app 中显示 Bot 终端'

/**
 * 关闭状态启动/同步时收回显示：只读 `ls` 定位专用 space（名称 + workspaceRoot folder），
 * 仅 park 其中匹配当前 Bot `terminal_ref`、终端名或本会话 owned 的终端；其它 space/终端不动。
 * 失败静默降级为 error/disabled 状态，下次同步重试。
 */
export async function applyDisabledHerdr(input: DisabledHerdrDeps): Promise<DisabledHerdrResult> {
  const layout = await readHerdrLayout(input.run)
  if (layout === null) {
    return { state: 'disabled', message: '已关闭；herdr-app 未运行，等待可用时收回显示' }
  }
  if (layout === 'invalid') {
    return { state: 'error', message: '已关闭，但 herdr-app 返回数据无法识别，未能收回显示' }
  }
  let bots: Bot[]
  try {
    bots = await input.getBots()
  } catch {
    return { state: 'error', message: '已关闭，但无法读取 Bot 列表，未能收回显示' }
  }
  if (bots.length === 0 && input.owned.size === 0) {
    return { state: 'disabled', message: DISABLED_MESSAGE }
  }
  let workspaceRoot: string
  try {
    workspaceRoot = await input.getWorkspaceRoot()
  } catch {
    return { state: 'error', message: '已关闭，但无法读取工作空间路径，未能收回显示' }
  }
  const botsSpace = findBotsSpace(layout, HERDR_BOTS_SPACE_NAME, workspaceRoot)
  const park = new Set<string>()
  if (botsSpace) {
    for (const ref of findBotsSpaceTerminals(botsSpace, bots)) park.add(ref)
    // 本会话 owned 且仍在专用 space 的终端也收回（即使 Bot 已改名/删除）
    for (const tab of botsSpace.tabs) {
      for (const terminal of tab.terminals) {
        if (terminal.pane && input.owned.has(terminal.terminal)) park.add(terminal.terminal)
      }
    }
  }
  let failed = 0
  for (const ref of park) {
    if (await parkHerdrTerminal(input.run, ref)) {
      input.owned.delete(ref)
    } else {
      input.owned.add(ref)
      failed += 1
    }
  }
  // 不在专用 space 中的旧 owned（用户已移动/空间被删/无 pane）不再跟踪，也不 park 其它 space
  for (const ref of [...input.owned]) {
    if (!park.has(ref)) input.owned.delete(ref)
  }
  if (failed > 0) {
    return { state: 'error', message: `已关闭，但有 ${failed} 个终端未能收回显示，稍后重试` }
  }
  return { state: 'disabled', message: DISABLED_MESSAGE }
}
