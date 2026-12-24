export type WindowCloseBehavior = 'hide' | 'close'

export interface WindowCloseDecision {
  platform: NodeJS.Platform
  isQuitting: boolean
  closeToTray: boolean
  trayAvailable: boolean
}

/** 窗口关闭决策（ADR-0028）：所有平台一致遵守 closeToTray；退出流程始终关闭窗口。 */
export function decideWindowClose(options: WindowCloseDecision): WindowCloseBehavior {
  if (options.isQuitting) return 'close'
  if (options.closeToTray && options.trayAvailable) return 'hide'
  return 'close'
}

export function isWindowUsable(window: {
  isVisible(): boolean
  isMinimized(): boolean
} | null): boolean {
  return Boolean(window && window.isVisible() && !window.isMinimized())
}
