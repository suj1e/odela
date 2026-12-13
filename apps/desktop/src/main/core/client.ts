import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { connect, type Socket } from 'node:net'

const PROTOCOL_VERSION = '1'
const MAX_FRAME_BYTES = 72 * 1024 * 1024
const CONNECT_TIMEOUT_MS = 5_000
const AUTH_TIMEOUT_MS = 10_000
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000

export interface CoreErrorPayload {
  code: string
  message: string
  retryable?: boolean
  details?: unknown
  harnessId?: string
  sessionId?: string
}

export interface CoreResponseFrame {
  id: string
  ok: boolean
  protocolVersion?: string
  result?: unknown
  error?: CoreErrorPayload
}

export interface CoreEventFrame {
  type: string
  protocolVersion?: string
  seq: number
  sessionId: string
  [key: string]: unknown
}

export interface CoreCommandFrame {
  id: string
  type: string
  protocolVersion: string
  sessionId?: string
  [key: string]: unknown
}

export type CoreCommandInput = {
  type: string
  sessionId?: string
  [key: string]: unknown
}

export interface CoreClientOptions {
  connectPath: string
  token: string
}

export class CoreProtocolError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CoreProtocolError'
  }
}

export class CoreAuthError extends CoreProtocolError {
  constructor(message: string) {
    super(message)
    this.name = 'CoreAuthError'
  }
}

export class CoreDisconnectedError extends Error {
  constructor(message = 'core connection closed') {
    super(message)
    this.name = 'CoreDisconnectedError'
  }
}

export class CoreRequestError extends Error {
  readonly code: string
  readonly retryable: boolean

  constructor(error: CoreErrorPayload) {
    super(error.message)
    this.name = 'CoreRequestError'
    this.code = error.code
    this.retryable = error.retryable ?? false
  }
}

interface PendingRequest {
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
  timer: NodeJS.Timeout | null
}

type Frame = CoreResponseFrame | CoreEventFrame

function isResponseFrame(frame: Frame): frame is CoreResponseFrame {
  return 'ok' in frame && typeof frame.ok === 'boolean'
}

export class CoreClient {
  readonly #events = new EventEmitter()
  readonly #pending = new Map<string, PendingRequest>()
  readonly #options: CoreClientOptions
  #socket: Socket | null = null
  #buffer = ''
  #auth: { resolve: () => void; reject: (reason: unknown) => void } | null = null
  #version: string | null = null
  #closed = false

  constructor(options: CoreClientOptions) {
    this.#options = options
  }

  get connected(): boolean {
    return this.#socket !== null && !this.#closed
  }

  /** Version reported by the core auth handshake; null for legacy cores. */
  get version(): string | null {
    return this.#version
  }

  async connect(): Promise<void> {
    if (this.#socket) return
    const socket = connect({ path: this.#options.connectPath })
    const { promise, resolve, reject } = Promise.withResolvers<void>()
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new CoreDisconnectedError('core connect timed out'))
    }, CONNECT_TIMEOUT_MS)

    socket.once('connect', () => {
      clearTimeout(timer)
      resolve()
    })
    socket.once('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })

    await promise
    this.#socket = socket
    this.#attach(socket)
    await this.#handshake()
  }

  async request<T = unknown>(
    command: CoreCommandInput,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    requestId?: string
  ): Promise<T> {
    const socket = this.#socket
    if (!socket || this.#closed) throw new CoreDisconnectedError()

    const id = requestId ?? randomUUID()
    const frame: CoreCommandFrame = {
      ...command,
      id,
      protocolVersion: PROTOCOL_VERSION
    }

    const { promise, resolve, reject } = Promise.withResolvers<T>()
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            this.#pending.delete(id)
            reject(
              new CoreRequestError({
                code: 'timeout',
                message: `core request timed out: ${command.type}`
              })
            )
          }, timeoutMs)
        : null

    this.#pending.set(id, { resolve: (value) => resolve(value as T), reject, timer })
    socket.write(`${JSON.stringify(frame)}\n`)
    return promise
  }

  onEvent(listener: (event: CoreEventFrame) => void): () => void {
    this.#events.on('event', listener)
    return () => this.#events.off('event', listener)
  }

  onClose(listener: (error: Error) => void): () => void {
    this.#events.on('close', listener)
    return () => this.#events.off('close', listener)
  }

  close(): void {
    if (this.#closed) return
    this.#closed = true
    this.#socket?.destroy()
    this.#socket = null
    this.#rejectPending(new CoreDisconnectedError())
  }

  #attach(socket: Socket): void {
    socket.setNoDelay(true)
    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => this.#consume(chunk))
    socket.on('error', (error) => {
      this.#fail(new CoreDisconnectedError(error.message))
    })
    socket.on('close', () => {
      this.#fail(new CoreDisconnectedError())
    })
  }

  async #handshake(): Promise<void> {
    if (!this.#socket) throw new CoreDisconnectedError()
    const socket = this.#socket
    const { promise, resolve, reject } = Promise.withResolvers<void>()
    this.#auth = { resolve, reject }

    const onClose = (): void => reject(new CoreDisconnectedError('core closed during auth'))
    socket.once('close', onClose)
    const timer = setTimeout(() => reject(new CoreAuthError('core auth timed out')), AUTH_TIMEOUT_MS)

    try {
      const auth = { token: this.#options.token, protocolVersion: PROTOCOL_VERSION }
      socket.write(`${JSON.stringify(auth)}\n`)
      await promise
    } finally {
      clearTimeout(timer)
      socket.off('close', onClose)
      this.#auth = null
    }
  }

  #consume(chunk: string): void {
    this.#buffer += chunk
    if (this.#buffer.length > MAX_FRAME_BYTES) {
      this.#buffer = ''
      this.#fail(new CoreProtocolError('core frame exceeds 72 MiB'))
      return
    }

    let newline = this.#buffer.indexOf('\n')
    while (newline !== -1) {
      const line = this.#buffer.slice(0, newline).trim()
      this.#buffer = this.#buffer.slice(newline + 1)
      if (line) this.#handleLine(line)
      newline = this.#buffer.indexOf('\n')
    }
  }

  #handleLine(line: string): void {
    let frame: Frame
    try {
      frame = JSON.parse(line) as Frame
    } catch (error) {
      this.#fail(new CoreProtocolError(`invalid core frame: ${String(error)}`))
      return
    }

    if (this.#auth) {
      const auth = this.#auth
      this.#auth = null
      const ack = frame as unknown as {
        ok?: boolean
        protocolVersion?: string
        version?: string
        error?: string
      }
      this.#version = typeof ack.version === 'string' ? ack.version : null
      if (ack.ok !== true) {
        auth.reject(new CoreAuthError(ack.error ?? 'core auth rejected'))
        this.close()
        return
      }
      if (ack.protocolVersion !== PROTOCOL_VERSION) {
        auth.reject(new CoreAuthError(`unsupported core protocol: ${ack.protocolVersion ?? 'none'}`))
        this.close()
        return
      }
      auth.resolve()
      return
    }

    if (isResponseFrame(frame)) {
      this.#handleResponse(frame)
      return
    }
    if (typeof frame.type === 'string') {
      this.#events.emit('event', frame)
      return
    }
    this.#fail(new CoreProtocolError('core frame has neither ok nor type'))
  }

  #handleResponse(response: CoreResponseFrame): void {
    if (!response.id) {
      this.#rejectPending(new CoreRequestError(response.error ?? { code: 'bad_request', message: 'core returned an uncorrelated error' }))
      return
    }

    const pending = this.#pending.get(response.id)
    if (!pending) return
    this.#pending.delete(response.id)
    if (pending.timer) clearTimeout(pending.timer)

    if (response.ok) {
      pending.resolve(response.result)
    } else {
      pending.reject(new CoreRequestError(response.error ?? { code: 'internal', message: 'core request failed' }))
    }
  }

  #rejectPending(error: unknown): void {
    for (const pending of this.#pending.values()) {
      if (pending.timer) clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.#pending.clear()
  }

  #fail(error: Error): void {
    if (this.#closed && error instanceof CoreDisconnectedError) return
    this.#closed = true
    this.#socket?.destroy()
    this.#socket = null
    this.#rejectPending(error)
    this.#auth?.reject(error)
    this.#auth = null
    this.#events.emit('close', error)
  }
}
