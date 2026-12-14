import { mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { app, crashReporter, powerMonitor, screen, type BrowserWindow, type Display } from 'electron'
import { createLogWriter } from '../log'
import { DEFAULT_DIAGNOSTICS, readDiagnosticsConfig, type DiagnosticsConfig } from './config'
import {
  MAX_RENDERER_RELOADS,
  RENDERER_RELOAD_WINDOW_MS,
  errorDetails,
  shouldReloadRenderer,
  urlOrigin
} from './format'

let config: DiagnosticsConfig = DEFAULT_DIAGNOSTICS
let log: ReturnType<typeof createLogWriter> = () => {}

let rendererReloads = 0
let lastRendererReloadAt = 0
let appQuitting = false

function displaySummary(display: Display): Record<string, unknown> {
  return {
    id: display.id,
    label: display.label,
    bounds: display.bounds,
    workArea: display.workArea,
    scaleFactor: display.scaleFactor,
    rotation: display.rotation,
    internal: display.internal
  }
}

function windowSummary(window: BrowserWindow): Record<string, unknown> {
  if (window.isDestroyed()) return { destroyed: true }
  const bounds = window.getBounds()
  return {
    bounds,
    display: screen.getDisplayMatching(bounds).id,
    maximized: window.isMaximized(),
    minimized: window.isMinimized(),
    fullScreen: window.isFullScreen(),
    visible: window.isVisible()
  }
}

function enableChromiumLog(): void {
  const dir = join(app.getPath('userData'), 'diagnostics')
  const file = join(dir, 'chromium.log')
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    if (statSync(file).size > 5 * 1024 * 1024) {
      rmSync(`${file}.1`, { force: true })
      renameSync(file, `${file}.1`)
    }
  } catch {
    // first run or a missing/rotated log
  }
  app.commandLine.appendSwitch('enable-logging', 'file')
  app.commandLine.appendSwitch('log-file', file)
}

function enableCrashDumps(): void {
  crashReporter.start({
    productName: 'odela',
    uploadToServer: false,
    compress: false
  })
  log('info', 'crash-dumps', { directory: app.getPath('crashDumps') })
  const last = crashReporter.getLastCrashReport()
  if (last) log('warn', 'previous-crash-report', { date: last.date, id: last.id })
}

interface GpuAttributes {
  glRenderer?: string
  glImplementationParts?: string
  inProcessGpu?: boolean
  sandboxed?: boolean
  skiaBackendType?: string
}

interface GpuDevice {
  active?: boolean
  deviceString?: string
}

async function sampleGpu(): Promise<void> {
  if (!config.mainLog) return
  try {
    const info = (await app.getGPUInfo('complete')) as {
      auxAttributes?: GpuAttributes
      gpuDevice?: GpuDevice[]
    }
    const attrs = info.auxAttributes ?? {}
    log('info', 'gpu-steady', {
      features: app.getGPUFeatureStatus(),
      disableGpuSwitch: app.commandLine.hasSwitch('disable-gpu'),
      glRenderer: attrs.glRenderer,
      glImplementationParts: attrs.glImplementationParts,
      inProcessGpu: attrs.inProcessGpu,
      sandboxed: attrs.sandboxed,
      skiaBackendType: attrs.skiaBackendType,
      activeDevices: (info.gpuDevice ?? [])
        .filter((device) => device.active)
        .map((device) => device.deviceString)
    })
  } catch (error) {
    log('warn', 'gpu-steady-failed', errorDetails(error))
  }
}

/**
 * Main-process crashes kill the app before any window listener can run; the
 * monitor variant observes without changing Node's default crash behavior.
 */
export function installProcessDiagnostics(): void {
  config = readDiagnosticsConfig()
  if (config.mainLog) log = createLogWriter('main.log')
  if (config.chromiumLog) enableChromiumLog()
  if (config.crashDumps) enableCrashDumps()

  log('info', 'process-start', {
    pid: process.pid,
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    arch: process.arch,
    system: process.getSystemVersion(),
    diagnostics: config
  })
  process.on('uncaughtExceptionMonitor', (error) => {
    log('error', 'uncaught-exception', errorDetails(error))
  })
  app.on('child-process-gone', (_event, details) => {
    log('error', 'child-process-gone', details)
  })
  app.on('before-quit', () => {
    appQuitting = true
    log('info', 'before-quit')
  })
  app.on('will-quit', () => log('info', 'will-quit'))
}

export function installAppDiagnostics(): void {
  log('info', 'app-ready', {
    version: app.getVersion(),
    packaged: app.isPackaged,
    locale: app.getLocale()
  })
  log('info', 'displays', screen.getAllDisplays().map(displaySummary))
  setTimeout(() => void sampleGpu(), 2500)

  powerMonitor.on('suspend', () => log('info', 'power-suspend'))
  powerMonitor.on('resume', () => log('info', 'power-resume'))
  powerMonitor.on('lock-screen', () => log('info', 'power-lock-screen'))
  powerMonitor.on('unlock-screen', () => log('info', 'power-unlock-screen'))

  screen.on('display-added', (_event, display) => {
    log('info', 'display-added', displaySummary(display))
  })
  screen.on('display-removed', (_event, display) => {
    log('info', 'display-removed', displaySummary(display))
  })
  screen.on('display-metrics-changed', (_event, display, changedMetrics) => {
    log('info', 'display-metrics-changed', {
      changedMetrics,
      display: displaySummary(display)
    })
  })
}

export function installWindowDiagnostics(window: BrowserWindow): void {
  const contents = window.webContents

  contents.on('render-process-gone', (_event, details) => {
    log('error', 'render-process-gone', {
      reason: details.reason,
      exitCode: details.exitCode,
      window: windowSummary(window)
    })
    recoverRenderer(window, details.reason)
  })
  contents.on('unresponsive', () => log('warn', 'renderer-unresponsive', windowSummary(window)))
  contents.on('responsive', () => log('info', 'renderer-responsive', windowSummary(window)))
  contents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    log('warn', 'did-fail-load', {
      errorCode,
      errorDescription,
      isMainFrame,
      url: urlOrigin(validatedURL)
    })
  })
  contents.on('preload-error', (_event, preloadPath, error) => {
    log('error', 'preload-error', {
      file: preloadPath.split(/[\\/]/).pop(),
      ...errorDetails(error)
    })
  })
  contents.on('did-finish-load', () => {
    log('info', 'renderer-loaded', { url: urlOrigin(contents.getURL()) })
  })

  window.once('ready-to-show', () => log('info', 'window-ready-to-show', windowSummary(window)))
  window.on('maximize', () => log('info', 'window-maximize', windowSummary(window)))
  window.on('unmaximize', () => log('info', 'window-unmaximize', windowSummary(window)))
  window.on('minimize', () => log('info', 'window-minimize', windowSummary(window)))
  window.on('restore', () => log('info', 'window-restore', windowSummary(window)))
  window.on('enter-full-screen', () => log('info', 'window-enter-full-screen', windowSummary(window)))
  window.on('leave-full-screen', () => log('info', 'window-leave-full-screen', windowSummary(window)))
  window.on('show', () => log('info', 'window-show', windowSummary(window)))
  window.on('hide', () => log('info', 'window-hide', windowSummary(window)))
  window.on('close', () => log('info', 'window-close', windowSummary(window)))
}

function recoverRenderer(window: BrowserWindow, reason: string): void {
  if (appQuitting || reason === 'clean-exit' || window.isDestroyed()) return

  const now = Date.now()
  if (now - lastRendererReloadAt > RENDERER_RELOAD_WINDOW_MS) rendererReloads = 0
  if (!shouldReloadRenderer(now, lastRendererReloadAt, rendererReloads)) {
    log('error', 'renderer-reload-skipped', { reason, attempts: rendererReloads })
    return
  }

  rendererReloads += 1
  lastRendererReloadAt = now
  log('warn', 'renderer-reload', { reason, attempt: rendererReloads })
  setTimeout(() => {
    if (!window.isDestroyed()) window.webContents.reload()
  }, 250)
}
