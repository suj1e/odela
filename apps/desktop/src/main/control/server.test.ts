import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { connect, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { socketListenPath } from '../named-pipe'
import type { ControlPaths } from './paths'
import { ControlServer } from './server'

const cleanups: Array<() => Promise<void> | void> = []

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

async function testPaths(): Promise<ControlPaths> {
  const runDir = await mkdtemp(join(tmpdir(), 'odela-control-test-'))
  const socketPath = join(runDir, 'control.sock')
  cleanups.push(() => rm(runDir, { recursive: true, force: true }))
  return {
    runDir,
    socketPath,
    tokenPath: join(runDir, 'control.token'),
    listenPath: socketListenPath('odela-control', socketPath)
  }
}

function readFrame(socket: Socket): Promise<Record<string, unknown>> {
  const { promise, resolve } = Promise.withResolvers<Record<string, unknown>>()
  let buffer = ''
  const onData = (chunk: string): void => {
    buffer += chunk
    const newline = buffer.indexOf('\n')
    if (newline === -1) return
    socket.off('data', onData)
    resolve(JSON.parse(buffer.slice(0, newline)) as Record<string, unknown>)
  }
  socket.setEncoding('utf8')
  socket.on('data', onData)
  return promise
}

describe('ControlServer', () => {
  it('authenticates and dispatches status', async () => {
    const paths = await testPaths()
    const server = new ControlServer(paths, {
      async dispatch() {
        return { app: { running: true, version: '0.1.0' }, panes: [], sessions: [] }
      }
    })
    cleanups.push(() => server.close())
    await server.start()

    const token = (await readFile(paths.tokenPath, 'utf8')).trim()
    const socket = connect(paths.listenPath)
    cleanups.push(() => {
      socket.destroy()
    })
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve)
      socket.once('error', reject)
    })

    socket.write(`${JSON.stringify({ protocolVersion: '1', token })}\n`)
    await expect(readFrame(socket)).resolves.toMatchObject({ ok: true })

    socket.write(
      `${JSON.stringify({ id: '1', protocolVersion: '1', command: 'status', args: {} })}\n`
    )
    await expect(readFrame(socket)).resolves.toMatchObject({
      id: '1',
      ok: true,
      data: { app: { running: true } }
    })
  })

  it('rejects a bad token', async () => {
    const paths = await testPaths()
    const server = new ControlServer(paths, { async dispatch() { return {} } })
    cleanups.push(() => server.close())
    await server.start()

    const socket = connect(paths.listenPath)
    cleanups.push(() => {
      socket.destroy()
    })
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve)
      socket.once('error', reject)
    })

    socket.write(`${JSON.stringify({ protocolVersion: '1', token: 'wrong' })}\n`)
    await expect(readFrame(socket)).resolves.toMatchObject({
      ok: false,
      error: { code: 'permission_denied' }
    })
  })
})
