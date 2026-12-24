import type { HerdrIntegrationStatus } from '@shared/herdr'
import type { Preferences } from '@shared/preferences'
import type { Bot } from '@shared/protocol'
import type { HerdrCommandResult } from './herdr-cli'

export interface HerdrIntegrationDeps {
  getPreferences: () => Preferences
  getBots: () => Promise<Bot[]>
  run: (args: readonly string[]) => Promise<HerdrCommandResult>
  now?: () => string
  onStatus?: (status: HerdrIntegrationStatus) => void
}

/** 解析 `herdr-app ls` 输出：收集所有已拥有 pane 的 terminal 地址（含嵌套 sub_agents）。 */
export function parseHerdrLayout(stdout: string): Set<string> | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  if (!Array.isArray(record.spaces)) return null
  const panes = new Set<string>()
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    if (typeof value !== 'object' || value === null) return
    const node = value as Record<string, unknown>
    if (
      typeof node.terminal === 'string' &&
      node.terminal.length > 0 &&
      typeof node.pane === 'string' &&
      node.pane.length > 0
    ) {
      panes.add(node.terminal)
    }
    for (const child of Object.values(node)) visit(child)
  }
  visit(record.spaces)
  return panes
}

export interface PlacementPlan {
  /** 需要 terminal.keep 的 terminal（尚未有 pane） */
  keep: string[]
  /** 由 odela 放入、已不再需要且在 pane 中：terminal.park */
  park: string[]
  /** 由 odela 跟踪但已不在 pane 中且不再需要：只移除跟踪 */
  forget: string[]
}

/** 幂等放置计划（纯函数）：只处理 desired 与 odela 自己拥有的 refs，绝不碰其它 pane。 */
export function computePlacementPlan(input: {
  desired: readonly string[]
  panes: ReadonlySet<string>
  owned: ReadonlySet<string>
}): PlacementPlan {
  const desiredSet = new Set<string>()
  for (const ref of input.desired) {
    if (typeof ref === 'string' && ref.trim().length > 0) desiredSet.add(ref)
  }
  const keep: string[] = []
  for (const ref of desiredSet) {
    if (!input.panes.has(ref)) keep.push(ref)
  }
  const park: string[] = []
  const forget: string[] = []
  for (const ref of input.owned) {
    if (desiredSet.has(ref)) continue
    if (input.panes.has(ref)) park.push(ref)
    else forget.push(ref)
  }
  return { keep, park, forget }
}

/**
 * 「在 herdr-app 中显示 Bot 终端」集成：
 * - 仅用官方 CLI ls / terminal.keep / terminal.park；
 * - 只 park 本会话由 odela keep 成功的 terminal（owned）；
 * - herdr-app 不可用/命令失败静默降级并记录真实状态，不阻塞桌面；
 * - 单飞 + 合并重复触发。
 */
export class HerdrIntegration {
  private readonly owned = new Set<string>()
  private status: HerdrIntegrationStatus = {
    state: 'idle',
    message: '尚未同步到 herdr-app',
    managedCount: 0,
  }
  private syncing = false
  private queued = false
  private readonly now: () => string

  constructor(private readonly deps: HerdrIntegrationDeps) {
    this.now = deps.now ?? (() => new Date().toISOString())
  }

  getStatus(): HerdrIntegrationStatus {
    return { ...this.status, managedCount: this.owned.size }
  }

  async sync(): Promise<HerdrIntegrationStatus> {
    if (this.syncing) {
      this.queued = true
      return this.getStatus()
    }
    this.syncing = true
    try {
      if (!this.deps.getPreferences().showBotInHerdrApp) await this.applyDisabled()
      else await this.applyEnabled()
    } catch {
      this.setStatus('error', '同步 herdr-app 失败，稍后重试')
    } finally {
      this.syncing = false
      if (this.queued) {
        this.queued = false
        void this.sync()
      }
    }
    return this.getStatus()
  }

  private setStatus(
    state: HerdrIntegrationStatus['state'],
    message: string,
  ): void {
    this.status = {
      state,
      message,
      managedCount: this.owned.size,
      lastSyncAt: this.now(),
    }
    this.deps.onStatus?.(this.getStatus())
  }

  private async readLayout(): Promise<Set<string> | null | 'invalid'> {
    const result = await this.deps.run(['ls'])
    if (!result.ok) return null
    const panes = parseHerdrLayout(result.stdout)
    return panes ?? 'invalid'
  }

  private async keepTerminal(ref: string): Promise<boolean> {
    const result = await this.deps.run(['do', 'terminal.keep', '--terminal', ref, '--place', 'tab'])
    return result.ok
  }

  private async parkTerminal(ref: string): Promise<boolean> {
    const result = await this.deps.run(['do', 'terminal.park', '--terminal', ref])
    return result.ok
  }

  private async applyDisabled(): Promise<void> {
    const disabledMessage = '已关闭：不在 herdr-app 中显示 Bot 终端'
    if (this.owned.size === 0) {
      this.setStatus('disabled', disabledMessage)
      return
    }
    const layout = await this.readLayout()
    if (layout === null) {
      this.setStatus('disabled', '已关闭；herdr-app 未运行，等待可用时收回显示')
      return
    }
    if (layout === 'invalid') {
      this.setStatus('error', '已关闭，但 herdr-app 返回数据无法识别，未能收回显示')
      return
    }
    let failed = 0
    for (const ref of [...this.owned]) {
      if (!layout.has(ref)) {
        this.owned.delete(ref)
        continue
      }
      if (await this.parkTerminal(ref)) this.owned.delete(ref)
      else failed += 1
    }
    if (failed > 0) {
      this.setStatus('error', `已关闭，但有 ${failed} 个终端未能收回显示，稍后重试`)
    } else {
      this.setStatus('disabled', disabledMessage)
    }
  }

  private async applyEnabled(): Promise<void> {
    const layout = await this.readLayout()
    if (layout === null) {
      this.setStatus('unavailable', 'herdr-app 未运行或不可用')
      return
    }
    if (layout === 'invalid') {
      this.setStatus('error', 'herdr-app 返回数据无法识别，稍后重试')
      return
    }
    let bots: Bot[]
    try {
      bots = await this.deps.getBots()
    } catch {
      this.setStatus('error', '无法读取 Bot 列表，稍后重试同步')
      return
    }
    const desired = bots
      .map((bot) => bot.terminal_ref)
      .filter((ref): ref is string => typeof ref === 'string' && ref.trim().length > 0)
    const plan = computePlacementPlan({ desired, panes: layout, owned: this.owned })
    for (const ref of plan.forget) this.owned.delete(ref)
    let failed = 0
    for (const ref of plan.park) {
      if (await this.parkTerminal(ref)) this.owned.delete(ref)
      else failed += 1
    }
    for (const ref of plan.keep) {
      if (await this.keepTerminal(ref)) this.owned.add(ref)
      else failed += 1
    }
    if (failed > 0) {
      this.setStatus('error', `同步 herdr-app 失败（${failed} 个终端），稍后重试`)
      return
    }
    const desiredCount = new Set(desired).size
    this.setStatus(
      'synced',
      desiredCount === 0
        ? '已同步：没有需要显示的 Bot 终端'
        : `已同步到 herdr-app：${desiredCount} 个 Bot 终端`,
    )
  }
}
