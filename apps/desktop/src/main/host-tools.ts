import { clipboard } from 'electron'
import type { CoreEventFrame } from './core/client'
import type { BrowserHost } from './browser/host'
import type { CoreService } from './core/service'
import type { FilesService } from './files/service'

type ToolArgs = Record<string, unknown>

function textContent(text: string): Array<{ type: 'text'; text: string }> {
  return [{ type: 'text', text }]
}

function requireString(args: ToolArgs, name: string): string {
  const value = args[name]
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is required`)
  return value
}

function requireText(args: ToolArgs, name: string): string {
  const value = args[name]
  if (typeof value !== 'string') throw new Error(`${name} is required`)
  return value
}

async function execute(
  toolName: string,
  args: ToolArgs,
  cwd: string,
  files: FilesService,
  browser: BrowserHost | null,
  openBrowserPane: () => void
): Promise<string> {
  files.ensureRoot(cwd)
  switch (toolName) {
    case 'read_file': {
      const content = await files.read(cwd, requireString(args, 'path'))
      return content.content
    }
    case 'write_file': {
      await files.write(cwd, requireString(args, 'path'), requireText(args, 'content'))
      return 'saved'
    }
    case 'list_files': {
      const path = typeof args.path === 'string' ? args.path : ''
      const entries = await files.list(cwd, path)
      return JSON.stringify(entries, null, 2)
    }
    case 'browser_open': {
      if (!browser) throw new Error('browser is not ready')
      const url = requireString(args, 'url')
      const active = browser.tabs().find((tab) => tab.active)
      if (active) browser.navigate(active.id, url)
      else browser.createTab(url)
      openBrowserPane()
      return url
    }
    case 'browser_snapshot': {
      if (!browser) throw new Error('browser is not ready')
      const active = browser.tabs().find((tab) => tab.active)
      if (!active) throw new Error('no active browser tab')
      return JSON.stringify(await browser.snapshot(active.id), null, 2)
    }
    case 'clipboard_read':
      return clipboard.readText()
    case 'clipboard_write':
      clipboard.writeText(requireText(args, 'text'))
      return 'copied'
    default:
      throw new Error(`unknown host tool: ${toolName}`)
  }
}

export async function handleHostUriEvent(
  event: CoreEventFrame,
  service: CoreService,
  files: FilesService
): Promise<void> {
  if (event.type !== 'host.uri.requested') return
  const request = event.request
  if (!request || typeof request !== 'object') return
  const call = request as {
    requestId?: unknown
    operation?: unknown
    url?: unknown
    content?: unknown
    cwd?: unknown
  }
  if (typeof call.requestId !== 'string' || typeof call.url !== 'string') return

  const fail = async (message: string): Promise<void> => {
    await service.hostUriResult(event.sessionId, call.requestId as string, {
      isError: true,
      error: message
    })
  }
  try {
    if (!call.url.startsWith('workspace://')) throw new Error('unsupported host URI scheme')
    const path = decodeURIComponent(call.url.slice('workspace://'.length)).replace(/^\/+/, '')
    const cwd = typeof call.cwd === 'string' ? call.cwd : ''
    if (!cwd) throw new Error('host URI has no workspace root')
    files.ensureRoot(cwd)
    if (call.operation === 'read') {
      const file = await files.read(cwd, path)
      await service.hostUriResult(event.sessionId, call.requestId, {
        content: file.content,
        contentType: 'text/plain'
      })
      return
    }
    if (call.operation === 'write') {
      if (typeof call.content !== 'string') throw new Error('write content is required')
      await files.write(cwd, path, call.content)
      await service.hostUriResult(event.sessionId, call.requestId, {})
      return
    }
    throw new Error('unsupported host URI operation')
  } catch (error) {
    await fail(error instanceof Error ? error.message : 'host URI failed')
  }
}

export async function handleHostToolEvent(
  event: CoreEventFrame,
  service: CoreService,
  files: FilesService,
  getBrowser: () => BrowserHost | null,
  openBrowserPane: () => void
): Promise<void> {
  if (event.type !== 'host.tool.requested') return
  const request = event.request
  if (!request || typeof request !== 'object') return
  const call = request as {
    requestId?: unknown
    toolName?: unknown
    arguments?: unknown
    cwd?: unknown
  }
  if (
    typeof call.requestId !== 'string' ||
    typeof call.toolName !== 'string' ||
    typeof call.cwd !== 'string' ||
    !call.arguments ||
    typeof call.arguments !== 'object'
  ) {
    return
  }
  let text = ''
  let isError = false
  try {
    text = await execute(
      call.toolName,
      call.arguments as ToolArgs,
      call.cwd,
      files,
      getBrowser(),
      openBrowserPane
    )
  } catch (error) {
    isError = true
    text = error instanceof Error ? error.message : 'host tool failed'
  }
  await service.hostToolResult(event.sessionId, call.requestId, textContent(text), isError)
}
