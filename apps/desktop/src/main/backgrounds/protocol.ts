import { net, protocol } from 'electron'
import { pathToFileURL } from 'node:url'
import type { BackgroundService } from './service'

export function registerBackgroundProtocol(service: BackgroundService): void {
  protocol.handle('odela-background', async (request) => {
    try {
      const url = new URL(request.url)
      const file = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      const path = service.filePath(url.hostname, file)
      if (!path) return new Response('Background not found', { status: 404 })
      return net.fetch(pathToFileURL(path).toString())
    } catch {
      return new Response('Background not found', { status: 404 })
    }
  })
}
