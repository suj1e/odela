export type WindowCloseBehavior = 'hide' | 'close'

export interface WindowCloseDecision {
  platform: NodeJS.Platform
  isQuitting: boolean
  closeToTray: boolean
  trayAvailable: boolean
}

/** 窗口关闭决策（ADR-0028）：macOS 关窗隐藏可从 Dock 恢复；其他平台按 closeToTray+托盘降级。 */
export function decideWindowClose(options: WindowCloseDecision): WindowCloseBehavior {
  if (options.isQuitting) return 'close'
  if (options.platform === 'darwin') return 'hide'
  if (options.closeToTray && options.trayAvailable) return 'hide'
  return 'close'
}

export function isWindowUsable(window: {
  isVisible(): boolean
  isMinimized(): boolean
} | null): boolean {
  return Boolean(window && window.isVisible() && !window.isMinimized())
}
