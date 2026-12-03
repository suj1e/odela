import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { socketListenPath } from '../named-pipe'
import { CoreClient, CoreRequestError } from './client'

const cleanups: Array<() => Promise<void> | void> = []

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

async function startFakeCore(
  onFrame: (frame: Record<string, unknown>, socket: Socket) => void,
  version?: string
): Promise<{ path: string; close: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'odela-core-test-'))
  const path = socketListenPath('odela-core', join(dir, 'core.sock'))
  const server: Server = createServer((socket) => {
    let buffer = ''
    let authenticated = false
    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => {
      buffer += chunk
      let newline = buffer.indexOf('\n')
      while (newline !== -1) {
        const line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 1)
        if (!line) continue
        const frame = JSON.parse(line) as Record<string, unknown>
        if (!authenticated) {
          authenticated = true
          socket.write(
            `${JSON.stringify({ ok: true, protocolVersion: '1', ...(version ? { version } : {}) })}\n`
          )
          newline = buffer.indexOf('\n')
          continue
        }
        onFrame(frame, socket)
        newline = buffer.indexOf('\n')
      }
    })
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(path, resolve)
  })

  cleanups.push(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await rm(dir, { recursive: true, force: true })
  })

  return {
    path,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }
}

describe('CoreClient', () => {
  it('fetches a snapshot and receives events', async () => {
    const core = await startFakeCore((frame, socket) => {
      if (frame.type === 'session.get') {
        socket.write(
          `${JSON.stringify({
            id: frame.id,
            ok: true,
            protocolVersion: '1',
            result: { snapshot: { seq: 3, session: { id: 's1' }, messages: [], tools: [], uiRequests: [] } }
          })}\n`
        )
        socket.write(
          `${JSON.stringify({ type: 'session.updated', seq: 4, sessionId: 's1', title: 'Hello' })}\n`
        )
      }
    })

    const client = new CoreClient({ connectPath: core.path, token: 'token' })
    cleanups.push(() => client.close())
    await client.connect()

    const event = new Promise<unknown>((resolve) => client.onEvent(resolve))
    const snapshot = await client.request<{ snapshot: { seq: number } }>({
      type: 'session.get',
      sessionId: 's1'
    })

    expect(snapshot.snapshot.seq).toBe(3)
    await expect(event).resolves.toMatchObject({ type: 'session.updated', seq: 4 })
  })

  it('exposes the version reported during auth', async () => {
    const core = await startFakeCore(() => {}, '9.9.9')
    const client = new CoreClient({ connectPath: core.path, token: 'token' })
    cleanups.push(() => client.close())
    await client.connect()
    expect(client.version).toBe('9.9.9')
  })

  it('rejects uncorrelated errors instead of hanging', async () => {
    const core = await startFakeCore((frame, socket) => {
      socket.write(
        `${JSON.stringify({
          id: '',
          ok: false,
          protocolVersion: '1',
          error: { code: 'bad_request', message: 'bad command' }
        })}\n`
      )
    })

    const client = new CoreClient({ connectPath: core.path, token: 'token' })
    cleanups.push(() => client.close())
    await client.connect()

    await expect(client.request({ type: 'session.get', sessionId: 's1' })).rejects.toBeInstanceOf(
      CoreRequestError
    )
  })
})
