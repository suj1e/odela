import type { PairPayload } from './pair'
import { WorkspaceClient } from './client'
import { parseEvent, type WorkspaceEvent } from './types'

export type WorkspaceSocketStatus = 'idle' | 'connecting' | 'open' | 'reconnecting'

export interface WorkspaceSocketHandlers {
  onEvent: (event: WorkspaceEvent) => void
  onStatus?: (status: WorkspaceSocketStatus) => void
}

interface Subscriber extends WorkspaceSocketHandlers {
  id: number
}

const sockets = new Map<string, WorkspaceSocket>()

class WorkspaceSocket {
  private readonly client: WorkspaceClient
  private readonly key: string
  private readonly subscribers = new Set<Subscriber>()
  private socket: WebSocket | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined
  private attempt = 0
  private nextId = 1
  private currentStatus: WorkspaceSocketStatus = 'idle'
  private closed = false

  constructor(pair: Pick<PairPayload, 'baseUrl' | 'token'>) {
    this.client = new WorkspaceClient(pair)
    this.key = `${this.client.baseUrl}\n${pair.token}`
  }

  subscribe(handlers: WorkspaceSocketHandlers): () => void {
    const subscriber: Subscriber = { ...handlers, id: this.nextId++ }
    this.subscribers.add(subscriber)
    if (this.subscribers.size === 1) this.connect()
    else subscriber.onStatus?.(this.currentStatus)
    return () => {
      this.subscribers.delete(subscriber)
      if (this.subscribers.size === 0) this.close()
    }
  }

  private status(status: WorkspaceSocketStatus): void {
    this.currentStatus = status
    for (const subscriber of this.subscribers) subscriber.onStatus?.(status)
  }

  private emit(event: WorkspaceEvent): void {
    for (const subscriber of this.subscribers) subscriber.onEvent(event)
  }

  private connect(): void {
    if (this.closed) return
    this.status(this.attempt === 0 ? 'connecting' : 'reconnecting')
    try {
      const socket = new WebSocket(this.client.eventSocketUrl())
      this.socket = socket
      socket.onopen = () => {
        if (this.closed) return
        this.attempt = 0
        this.status('open')
      }
      socket.onmessage = (message) => {
        if (this.closed || typeof message.data !== 'string') return
        let raw: unknown
        try {
          raw = JSON.parse(message.data)
        } catch {
          return
        }
        const event = parseEvent(raw)
        if (event) this.emit(event)
      }
      socket.onerror = () => {
        // React Native reports close details through onclose.
      }
      socket.onclose = () => {
        this.socket = null
        if (this.closed) return
        this.status('reconnecting')
        this.scheduleReconnect()
      }
    } catch {
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect(): void {
    if (this.closed) return
    const delay = Math.min(1000 * 2 ** Math.min(this.attempt, 4), 15_000) + Math.random() * 500
    this.attempt += 1
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = setTimeout(() => this.connect(), delay)
  }

  private close(): void {
    this.closed = true
    clearTimeout(this.reconnectTimer)
    this.reconnectTimer = undefined
    this.socket?.close()
    this.socket = null
    this.status('idle')
    sockets.delete(this.key)
  }
}

/**
 * One event socket per paired desktop. Every hook subscribes here instead of
 * opening its own WebSocket; the last unsubscribe closes the connection.
 */
export function subscribeWorkspaceEvents(
  pair: Pick<PairPayload, 'baseUrl' | 'token'>,
  handlers: WorkspaceSocketHandlers,
): () => void {
  const key = `${pair.baseUrl.replace(/\/+$/, '')}\n${pair.token}`
  let socket = sockets.get(key)
  if (!socket) {
    socket = new WorkspaceSocket(pair)
    sockets.set(key, socket)
  }
  return socket.subscribe(handlers)
}
