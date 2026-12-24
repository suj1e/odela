export const HERDR_BOTS_SPACE_NAME = 'odela bots'

export const HERDR_SYNC_STATES = ['idle', 'synced', 'disabled', 'unavailable', 'error'] as const
export type HerdrSyncState = (typeof HERDR_SYNC_STATES)[number]

export interface HerdrIntegrationStatus {
  state: HerdrSyncState
  /** 简短真实状态文案（成功/不可用/失败/关闭），不伪造成功。 */
  message: string
  /** 当前由 odela 放入并跟踪的显示数量 */
  managedCount: number
  lastSyncAt?: string
}

export const DEFAULT_HERDR_STATUS: HerdrIntegrationStatus = {
  state: 'idle',
  message: '尚未同步到 herdr-app',
  managedCount: 0,
}
