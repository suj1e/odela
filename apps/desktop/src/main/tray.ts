import { app, Menu, Tray, nativeImage, type NativeImage } from 'electron'
import { join } from 'node:path'
import { buildTrayMenuTemplate, type TrayMenuAction, type TrayMenuState } from './tray-menu'

function trayIconName(): string {
  if (process.platform === 'win32') return 'icon.ico'
  if (process.platform === 'darwin') return 'icon-mac.png'
  return 'icon-linux.png'
}

function loadTrayIcon(): NativeImage | null {
  const name = trayIconName()
  const candidates = [
    join(process.resourcesPath, name),
    join(app.getAppPath(), 'resources', name),
    join(__dirname, '../../resources', name),
    join(app.getAppPath(), 'resources', 'icon.png'),
  ]
  for (const candidate of candidates) {
    const image = nativeImage.createFromPath(candidate)
    if (image.isEmpty()) continue
    const size = process.platform === 'win32' ? 16 : process.platform === 'darwin' ? 18 : 22
    return image.resize({ width: size, height: size })
  }
  return null
}

export interface TrayHandle {
  available: boolean
  update(state: TrayMenuState): void
  destroy(): void
}

/** Tray 封装：创建失败/无托盘环境返回 available=false，不崩溃。 */
export function createTrayController(actions: TrayMenuAction): TrayHandle {
  try {
    const icon = loadTrayIcon()
    if (!icon) return { available: false, update: () => undefined, destroy: () => undefined }
    const tray = new Tray(icon)
    tray.setToolTip('odela')
    tray.on('click', actions.onToggleWindow)
    return {
      available: true,
      update(state: TrayMenuState) {
        const template = buildTrayMenuTemplate(state, actions).map((item) =>
          item.type === 'separator'
            ? { type: 'separator' as const }
            : {
                label: item.label,
                enabled: item.enabled ?? true,
                click: item.click,
              },
        )
        tray.setContextMenu(Menu.buildFromTemplate(template))
        tray.setToolTip(`odela · 未读 ${state.unreadTotal}`)
      },
      destroy() {
        tray.destroy()
      },
    }
  } catch {
    return { available: false, update: () => undefined, destroy: () => undefined }
  }
}
