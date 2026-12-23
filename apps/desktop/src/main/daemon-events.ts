import net from 'node:net'
import type { DaemonConnectionState } from '@shared/bridge'
import type { DaemonEvent } from '@shared/protocol'
import { describeSocketError } from './daemon-errors'
import { parseDaemonEventLine } from './daemon-wire'
import { drainLines, parseJsonRpcLine, serializeSubscribe } from './jsonrpc'

const INITIAL_RECONNECT_MS = 500
const MAX_RECONNECT_MS = 5_000
const SUBSCRIBE_ID = 1

/**
 * 事件流连接：events.subscribe 后按 contracts/events.md 解析 NDJSON 事件；
 * 断线自动退避重连，连上后通知 renderer 重新拉取全量状态。
 */
export class DaemonEventStream {
  private socket: net.Socket | null = null
  private retryTimer: NodeJS.Timeout | null = null
  private attempt = 0
  private stopped = true
  private hint: string | null = null
  private status: DaemonConnectionState = { state: 'connecting' }

  constructor(
    private readonly endpoint: string,
    private readonly onEvent: (event: DaemonEvent) => void,
    private readonly onStatus: (status: DaemonConnectionState) => void,
    private readonly onConnectFailure?: () => void,
  ) {}

  getStatus(): DaemonConnectionState {
    return this.status
  }

  /** 自动拉起 odelad 失败时的用户可读提示；连接成功后清除。 */
  setHint(hint: string | null): void {
    this.hint = hint
    if (this.status.state === 'reconnecting') {
      this.setStatus({ state: 'reconnecting', error: hint ?? this.status.error })
    }
  }

  start(): void {
    if (!this.stopped) return
    this.stopped = false
    this.connect()
  }

  stop(): void {
    this.stopped = true
    this.clearRetryTimer()
    this.dropSocket()
  }

  reconnectNow(): void {
    if (this.stopped) this.stopped = false
    this.clearRetryTimer()
    this.attempt = 0
    this.dropSocket()
    this.setStatus({ state: 'reconnecting', error: this.status.error })
    this.connect()
  }

  private clearRetryTimer(): void {
    if (!this.retryTimer) return
    clearTimeout(this.retryTimer)
    this.retryTimer = null
  }

  private dropSocket(): void {
    const socket = this.socket
    this.socket = null
    if (!socket) return
    socket.removeAllListeners()
    socket.destroy()
  }

  private setStatus(next: DaemonConnectionState): void {
    if (next.state === this.status.state && next.error === this.status.error) return
    this.status = next
    this.onStatus(next)
  }

  private markConnected(): void {
    this.attempt = 0
    this.hint = null
    this.setStatus({ state: 'connected' })
  }

  private scheduleReconnect(lastError?: string): void {
    if (this.stopped || this.retryTimer) return
    this.attempt += 1
    const delay = Math.min(
      MAX_RECONNECT_MS,
      INITIAL_RECONNECT_MS * 2 ** Math.min(this.attempt - 1, 4),
    )
    this.setStatus({
      state: 'reconnecting',
      error: this.hint ?? lastError ?? '与 odela daemon 的连接已断开，正在重连',
    })
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      this.connect()
    }, delay)
  }

  private connect(): void {
    if (this.stopped) return
    const socket = net.createConnection(this.endpoint)
    this.socket = socket
    let buffer = ''
    let lastError: string | undefined
    let failureCode: string | undefined
    let connected = false

    socket.setEncoding('utf8')
    socket.on('connect', () => {
      connected = true
      socket.write(serializeSubscribe(SUBSCRIBE_ID))
    })
    socket.on('data', (chunk: string) => {
      buffer += chunk
      const drained = drainLines(buffer)
      buffer = drained.rest
      for (const line of drained.lines) this.handleLine(socket, line)
    })
    socket.on('error', (error) => {
      failureCode = 'code' in error ? String((error as { code?: unknown }).code ?? '') : ''
      lastError = describeSocketError(error)
    })
    socket.on('close', () => {
      if (this.socket === socket) this.socket = null
      if (this.stopped) return
      if (!connected && (failureCode === 'ECONNREFUSED' || failureCode === 'ENOENT')) {
        this.onConnectFailure?.()
      }
      this.scheduleReconnect(lastError)
    })
  }

  private handleLine(socket: net.Socket, line: string): void {
    const event = parseDaemonEventLine(line)
    if (event) {
      this.markConnected()
      this.onEvent(event)
      return
    }
    const incoming = parseJsonRpcLine(line)
    if (!incoming || incoming.kind !== 'response' || incoming.id !== SUBSCRIBE_ID) return
    if (incoming.error) {
      const detail = incoming.error.message?.trim()
      socket.removeAllListeners()
      socket.destroy()
      this.socket = null
      this.scheduleReconnect(detail ? `订阅事件流失败：${detail}` : '订阅事件流失败')
      return
    }
    if (
      typeof incoming.result === 'object' &&
      incoming.result !== null &&
      (incoming.result as { subscribed?: unknown }).subscribed === true
    ) {
      this.markConnected()
      return
    }
    socket.removeAllListeners()
    socket.destroy()
    this.socket = null
    this.scheduleReconnect('订阅事件流失败：无效响应')
  }
}
