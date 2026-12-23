import { app, protocol } from 'electron'
import { DaemonClient } from './daemon-client'
import { resolveDaemonEndpoint } from './daemon-endpoint'
import { DesktopRuntime } from './desktop-runtime'
import { acquireSingleInstance } from './single-instance'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'odela-attachment',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
])

const endpoint = resolveDaemonEndpoint()
const client = new DaemonClient(endpoint)
let runtime: DesktopRuntime | null = null

const gotLock = acquireSingleInstance(app, () => runtime?.showMainWindow())
if (gotLock) {
  app
    .whenReady()
    .then(async () => {
      runtime = new DesktopRuntime(client, endpoint)
      await runtime.start()
    })
    .catch((error) => {
      console.error('[odela] startup failed', error)
      app.quit()
    })
  app.on('activate', () => runtime?.showMainWindow())
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('before-quit', () => {
    runtime?.dispose()
    runtime = null
  })
}
