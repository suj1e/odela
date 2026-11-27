import { timingSafeEqual } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { createServer, type Server, type Socket } from 'node:net'
import { connect } from 'node:net'
import type { ControlPaths } from './paths'
import { newControlToken, writeControlToken } from './token'

const PROTOCOL_VERSION = '1'
const MAX_FRAME_BYTES = 1024 * 1024
const AUTH_TIMEOUT_MS = 5_000
const PROBE_TIMEOUT_MS = 200

export type ControlErrorCode =
  | 'invalid_argument'
  | 'not_running'
  | 'permission_denied'
  | 'not_found'
  | 'conflict'
  | 'unsupported'
  | 'timeout'
  | 'internal'

export class ControlError extends Error {
  readonly code: ControlErrorCode
  readonly exitCode?: 2 | 3 | 4

  constructor(code: ControlErrorCode, message: string, exitCode?: 2 | 3 | 4) {
    super(message)
    this.code = code
    this.exitCode = exitCode
  }
}

export interface ControlRequest {
  id: string
  protocolVersion: string
  command: string
  args: Record<string, unknown>
}

export interface ControlHandlers {
  dispatch(command: string, args: Record<string, unknown>): Promise<Record<string, unknown>>
}

export class ControlServer {
  readonly #paths: ControlPaths
  readonly #handlers: ControlHandlers
  readonly #token: string
  readonly #connections = new Set<Socket>()
  #server: Server | null = null

  constructor(paths: ControlPaths, handlers: ControlHandlers) {
    this.#paths = paths
    this.#handlers = handlers
    this.#token = newControlToken()
  }

  async start(): Promise<void> {
    mkdirSync(this.#paths.runDir, { recursive: true, mode: 0o700 })

    if (existsSync(this.#paths.listenPath) && (await this.#canConnect())) {
      throw new ControlError('conflict', 'another control server is already listening')
    }

    if (process.platform !== 'win32' && existsSync(this.#paths.listenPath)) {
      rmSync(this.#paths.listenPath, { force: true })
    }

    const server = createServer((socket) => this.#handle(socket))
    this.#server = server

    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error): void => reject(error)
      server.once('error', onError)
      server.listen(this.#paths.listenPath, () => {
        server.off('error', onError)
        resolve()
      })
    })

    if (process.platform !== 'win32') chmodSync(this.#paths.listenPath, 0o600)
    writeControlToken(this.#paths.tokenPath, this.#token)
  }

  async close(): Promise<void> {
    for (const socket of this.#connections) socket.destroy()
    this.#connections.clear()

    const server = this.#server
    this.#server = null
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }

    if (process.platform !== 'win32') rmSync(this.#paths.listenPath, { force: true })
    rmSync(this.#paths.tokenPath, { force: true })
  }

  async #canConnect(): Promise<boolean> {
    const { promise, resolve } = Promise.withResolvers<boolean>()
    const socket = connect({ path: this.#paths.listenPath })
    const finish = (ok: boolean): void => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(PROBE_TIMEOUT_MS)
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
    socket.once('timeout', () => finish(false))
    return promise
  }

  #handle(socket: Socket): void {
    this.#connections.add(socket)
    socket.on('close', () => this.#connections.delete(socket))

    let buffer = ''
    let authenticated = false
    const authTimer = setTimeout(() => socket.destroy(), AUTH_TIMEOUT_MS)

    const send = (value: unknown): void => {
      if (socket.destroyed) return
      socket.write(`${JSON.stringify(value)}\n`)
    }

    socket.on('data', (chunk: string | Buffer) => {
      buffer += chunk.toString()
      if (buffer.length > MAX_FRAME_BYTES) {
        socket.destroy()
        return
      }

      let newline = buffer.indexOf('\n')
      while (newline !== -1) {
        const line = buffer.slice(0, newline).trim()
        buffer = buffer.slice(newline + 1)
        if (line) {
          if (!authenticated) {
            authenticated = this.#authenticate(line, send)
            if (!authenticated) {
              socket.destroy()
              return
            }
            clearTimeout(authTimer)
          } else {
            void this.#request(line, send)
          }
        }
        newline = buffer.indexOf('\n')
      }
    })
  }

  #authenticate(line: string, send: (value: unknown) => void): boolean {
    let auth: { token?: unknown; protocolVersion?: unknown }
    try {
      auth = JSON.parse(line) as { token?: unknown; protocolVersion?: unknown }
    } catch {
      send({
        protocolVersion: PROTOCOL_VERSION,
        ok: false,
        error: { code: 'invalid_argument', message: 'invalid auth frame' }
      })
      return false
    }

    if (auth.protocolVersion !== PROTOCOL_VERSION) {
      send({
        protocolVersion: PROTOCOL_VERSION,
        ok: false,
        error: { code: 'invalid_argument', message: 'unsupported protocol version' }
      })
      return false
    }

    if (typeof auth.token !== 'string' || !this.#tokenMatches(auth.token)) {
      send({
        protocolVersion: PROTOCOL_VERSION,
        ok: false,
        error: { code: 'permission_denied', message: 'invalid control token', exitCode: 4 }
      })
      return false
    }

    send({ protocolVersion: PROTOCOL_VERSION, ok: true })
    return true
  }

  #tokenMatches(candidate: string): boolean {
    const expected = Buffer.from(this.#token)
    const actual = Buffer.from(candidate)
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  }

  async #request(line: string, send: (value: unknown) => void): Promise<void> {
    let request: ControlRequest
    try {
      request = JSON.parse(line) as ControlRequest
    } catch {
      send({
        id: 'invalid',
        protocolVersion: PROTOCOL_VERSION,
        ok: false,
        error: { code: 'invalid_argument', message: 'invalid control frame' }
      })
      return
    }

    if (
      typeof request.id !== 'string' ||
      request.id.length === 0 ||
      request.protocolVersion !== PROTOCOL_VERSION ||
      typeof request.command !== 'string' ||
      typeof request.args !== 'object' ||
      request.args === null ||
      Array.isArray(request.args)
    ) {
      send({
        id: typeof request.id === 'string' && request.id.length > 0 ? request.id : 'invalid',
        protocolVersion: PROTOCOL_VERSION,
        ok: false,
        error: { code: 'invalid_argument', message: 'invalid control request', exitCode: 3 }
      })
      return
    }

    try {
      const data = await this.#handlers.dispatch(request.command, request.args)
      send({ id: request.id, protocolVersion: PROTOCOL_VERSION, ok: true, data })
    } catch (error) {
      const controlError =
        error instanceof ControlError
          ? error
          : new ControlError('internal', error instanceof Error ? error.message : 'internal error')
      send({
        id: request.id,
        protocolVersion: PROTOCOL_VERSION,
        ok: false,
        error: {
          code: controlError.code,
          message: controlError.message,
          ...(controlError.exitCode ? { exitCode: controlError.exitCode } : {})
        }
      })
    }
  }
}

export async function startControlServer(
  paths: ControlPaths,
  handlers: ControlHandlers
): Promise<ControlServer> {
  const server = new ControlServer(paths, handlers)
  await server.start()
  return server
}
