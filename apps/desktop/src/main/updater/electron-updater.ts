import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { app, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import { DOWNLOAD_PAGE_URL, type UpdaterState } from '@shared/updater'
import { isAutoInstallSupported } from './platform'
import {
  UpdaterController,
  type AutoUpdaterAdapter,
} from './updater-controller'

export interface UpdaterRuntime {
  controller: UpdaterController
  start(): void
  openDownloadPage(): Promise<void>
  dispose(): void
}

function createLogFile(userDataDir: string): (line: string) => void {
  const file = join(userDataDir, 'logs', 'updater.log')
  return (line: string) => {
    try {
      mkdirSync(dirname(file), { recursive: true })
      appendFileSync(file, `${new Date().toISOString()} ${line}\n`, 'utf8')
    } catch {
      // 日志失败不影响更新流程
    }
  }
}

function codesignOutput(execPath: string): string | null {
  try {
    const result = spawnSync('/usr/bin/codesign', ['-dv', '--verbose=4', execPath], {
      encoding: 'utf8',
      windowsHide: true,
    })
    if (result.error) return null
    return `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  } catch {
    return null
  }
}

export function createUpdaterRuntime(options: {
  currentVersion: string
  userDataDir: string
  autoCheckUpdates: boolean
  onState: (state: UpdaterState) => void
  onBeforeInstall: () => void
}): UpdaterRuntime {
  const log = createLogFile(options.userDataDir)
  if (!app.isPackaged) {
    const controller = new UpdaterController({
      enabled: false,
      currentVersion: options.currentVersion,
      manualRequired: false,
      autoCheckUpdates: false,
      onState: options.onState,
      log,
    })
    return {
      controller,
      start: () => undefined,
      openDownloadPage: async () => {
        await shell.openExternal(DOWNLOAD_PAGE_URL)
      },
      dispose: () => controller.dispose(),
    }
  }

  const manualRequired = !isAutoInstallSupported({
    platform: process.platform,
    execPath: app.getPath('exe'),
    appImage: process.env.APPIMAGE,
    runCodesign: codesignOutput,
  })
  const controller = new UpdaterController({
    enabled: true,
    currentVersion: options.currentVersion,
    manualRequired,
    autoCheckUpdates: options.autoCheckUpdates,
    onState: options.onState,
    onBeforeInstall: options.onBeforeInstall,
    log,
  })
  try {
    autoUpdater.autoDownload = !manualRequired
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.disableDifferentialDownload = true
    if (process.platform === 'win32') {
      ;(autoUpdater as unknown as { installDirectory?: string }).installDirectory = dirname(
        app.getPath('exe'),
      )
    }
    autoUpdater.logger = {
      info: (message?: unknown) => log(`info: ${String(message ?? '')}`),
      warn: (message?: unknown) => log(`warn: ${String(message ?? '')}`),
      error: (message?: unknown) => log(`error: ${String(message ?? '')}`),
      debug: (message?: unknown) => log(`debug: ${String(message ?? '')}`),
    } as unknown as typeof autoUpdater.logger
    controller.setAdapter(autoUpdater as unknown as AutoUpdaterAdapter)
  } catch (error) {
    log(`init failed: ${error instanceof Error ? error.name : 'unknown'}`)
  }
  return {
    controller,
    start: () => controller.start(options.autoCheckUpdates),
    openDownloadPage: async () => {
      await shell.openExternal(DOWNLOAD_PAGE_URL)
    },
    dispose: () => controller.dispose(),
  }
}
