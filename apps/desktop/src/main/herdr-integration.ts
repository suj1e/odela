import { HERDR_BOTS_SPACE_NAME, type HerdrIntegrationStatus } from '@shared/herdr'
import type { Preferences } from '@shared/preferences'
import type { Bot } from '@shared/protocol'
import type { HerdrCommandResult } from './herdr-cli'
import {
  createHerdrBotsSpace,
  keepHerdrTerminal,
  parkHerdrTerminal,
  readHerdrLayout,
  restoreHerdrView,
} from './herdr-actions'
import {
  computePlacementPlan,
  desiredTerminalRefs,
  findBotsSpace,
} from './herdr-layout'

export interface HerdrIntegrationDeps {
  getPreferences: () => Preferences
  getBots: () => Promise<Bot[]>
  getWorkspaceRoot: () => Promise<string>
  run: (args: readonly string[]) => Promise<HerdrCommandResult>
  now?: () => string
  onStatus?: (status: HerdrIntegrationStatus) => void
}

/**
 * 「在 herdr-app 中显示 Bot 终端」集成（ADR-0028 + 专用 space）：
 * - 只用官方 CLI：ls / space.new / space.select / tab.select / tab.close /
 *   terminal.keep / terminal.park；不直接碰内部文件/socket；
 * - Bot 终端统一放入专用 space `odela bots`（按名称 + workspaceRoot folder 识别）；
 * - 操作前记录 active space/tab，完成后恢复；失败也尝试恢复；
 * - 仅 park 本会话记录/迁移的 Bot terminal，不碰用户其它 space/tab/终端；
 * - herdr-app 不可用/失败静默降级并记录真实状态，单飞合并重复触发。
 */
export class HerdrIntegration {
  private readonly owned = new Set<string>()
  private readonly pendingInitialTabs = new Map<string, string>()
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

  private setStatus(state: HerdrIntegrationStatus['state'], message: string): void {
    this.status = { state, message, managedCount: this.owned.size, lastSyncAt: this.now() }
    this.deps.onStatus?.(this.getStatus())
  }

  private readonly run = (args: readonly string[]): Promise<HerdrCommandResult> =>
    this.deps.run(args)

  private async applyDisabled(): Promise<void> {
    const disabledMessage = '已关闭：不在 herdr-app 中显示 Bot 终端'
    if (this.owned.size === 0) {
      this.setStatus('disabled', disabledMessage)
      return
    }
    const layout = await readHerdrLayout(this.run)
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
      if (!layout.panes.has(ref)) {
        this.owned.delete(ref)
        continue
      }
      if (await parkHerdrTerminal(this.run, ref)) this.owned.delete(ref)
      else failed += 1
    }
    if (failed > 0) {
      this.setStatus('error', `已关闭，但有 ${failed} 个终端未能收回显示，稍后重试`)
    } else {
      this.setStatus('disabled', disabledMessage)
    }
  }

  private async applyEnabled(): Promise<void> {
    const layout = await readHerdrLayout(this.run)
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
    const desired = desiredTerminalRefs(bots)
    const originalSpaceId = layout.activeSpaceId
    const originalTabId = layout.activeTabId
    let targetSpaceId: string | null = null
    let failed = 0
    let restoreFailed = false

    if (desired.length > 0) {
      let workspaceRoot: string
      try {
        workspaceRoot = await this.deps.getWorkspaceRoot()
      } catch {
        this.setStatus('error', '无法读取工作空间路径，稍后重试')
        return
      }
      const existing = findBotsSpace(layout, HERDR_BOTS_SPACE_NAME, workspaceRoot)
      if (existing) {
        targetSpaceId = existing.id
      } else {
        const created = await createHerdrBotsSpace(this.run, HERDR_BOTS_SPACE_NAME, workspaceRoot)
        if (!created) {
          this.setStatus('error', `无法创建 ${HERDR_BOTS_SPACE_NAME} space，稍后重试`)
          return
        }
        targetSpaceId = created.spaceId
        if (created.initialTabId) {
          this.pendingInitialTabs.set(targetSpaceId, created.initialTabId)
        }
      }
    }
    for (const [spaceId, tabId] of [...this.pendingInitialTabs]) {
      const savedSpace = layout.spaces.find((space) => space.id === spaceId)
      if (spaceId === targetSpaceId) {
        if (savedSpace && !savedSpace.tabs.some((tab) => tab.id === tabId)) {
          this.pendingInitialTabs.delete(spaceId)
        }
        continue
      }
      if (!savedSpace || !savedSpace.tabs.some((tab) => tab.id === tabId)) {
        this.pendingInitialTabs.delete(spaceId)
      }
    }

    const plan = computePlacementPlan({
      desired,
      layout,
      targetSpaceId,
      owned: this.owned,
    })
    for (const ref of plan.adopt) this.owned.add(ref)
    for (const ref of plan.forget) this.owned.delete(ref)
    for (const ref of plan.park) {
      if (await parkHerdrTerminal(this.run, ref)) this.owned.delete(ref)
      else failed += 1
    }
    const keepQueue: string[] = []
    for (const ref of plan.keep) {
      if (plan.migrate.includes(ref)) {
        if (await parkHerdrTerminal(this.run, ref)) keepQueue.push(ref)
        else failed += 1
      } else {
        keepQueue.push(ref)
      }
    }

    let keptSuccess = 0
    let viewMayChange = false
    let selectedTarget = false
    if (targetSpaceId) {
      const alreadyOnTarget = layout.activeSpaceId === targetSpaceId
      const pendingTab = this.pendingInitialTabs.get(targetSpaceId)
      try {
        if (keepQueue.length > 0) {
          if (!alreadyOnTarget) {
            const selected = await this.run(['do', 'space.select', '--id', targetSpaceId])
            if (selected.ok) {
              selectedTarget = true
              viewMayChange = true
            } else {
              failed += keepQueue.length
            }
          } else {
            viewMayChange = true
          }
          if (selectedTarget || alreadyOnTarget) {
            for (const ref of keepQueue) {
              if (await keepHerdrTerminal(this.run, ref)) {
                this.owned.add(ref)
                keptSuccess += 1
              } else {
                failed += 1
              }
            }
          }
        }
        if (pendingTab && (plan.adopt.length > 0 || keptSuccess > 0)) {
          const closed = await this.run([
            'do',
            'tab.close',
            '--id',
            pendingTab,
            '--confirmed',
            'true',
          ])
          if (closed.ok) this.pendingInitialTabs.delete(targetSpaceId)
          else failed += 1
        }
      } finally {
        restoreFailed = await restoreHerdrView(this.run, {
          viewMayChange,
          selectedTarget,
          originalSpaceId,
          originalTabId,
          targetSpaceId,
        })
      }
    }

    for (const ref of plan.forget) this.owned.delete(ref)
    if (restoreFailed) {
      this.setStatus(
        'error',
        failed > 0
          ? `同步 herdr-app 失败（${failed} 个终端），且无法恢复原显示`
          : '已同步，但无法恢复 herdr-app 原显示的 space/tab',
      )
      return
    }
    if (failed > 0) {
      this.setStatus('error', `同步 herdr-app 失败（${failed} 个终端），稍后重试`)
      return
    }
    this.setStatus(
      'synced',
      desired.length === 0
        ? '已同步：没有需要显示的 Bot 终端'
        : `已在 ${HERDR_BOTS_SPACE_NAME} 中显示 ${this.owned.size} 个 Bot 终端`,
    )
  }


}
