import net from 'node:net'
import { DaemonRpcError, describeSocketError } from './daemon-errors'
import { drainLines, parseJsonRpcLine, serializeRequest } from './jsonrpc'

const REQUEST_TIMEOUT_MS = 20_000
/** sendToBot/answer 会等待 hc send（核心允许最长 75s），桌面超时需高于它。 */
export const LONG_REQUEST_TIMEOUT_MS = 120_000

interface PendingRequest {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

/**
 * JSON-RPC 2.0 请求通道：保持到 daemon 的单条本地 socket 连接，
 * 按 id 匹配响应；断线时清空挂起请求，下一次请求自动重连。
 */
export class DaemonRpc {
  private socket: net.Socket | null = null
  private connecting: Promise<net.Socket> | null = null
  private pending = new Map<number, PendingRequest>()
  private nextId = 1

  constructor(private readonly endpoint: string) {}

  async request(method: string, params: unknown, timeoutMs = REQUEST_TIMEOUT_MS): Promise<unknown> {
    const socket = await this.connect()
    const id = this.nextId++
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending.delete(id)) return
        reject(new DaemonRpcError('请求 odela daemon 超时，请重试'))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      try {
        socket.write(serializeRequest(id, method, params), (error) => {
          if (!error) return
          const pending = this.pending.get(id)
          if (!pending) return
          this.pending.delete(id)
          clearTimeout(pending.timer)
          pending.reject(new DaemonRpcError(describeSocketError(error)))
        })
      } catch (error) {
        this.pending.delete(id)
        clearTimeout(timer)
        reject(new DaemonRpcError(describeSocketError(error)))
      }
    })
  }

  close(): void {
    const socket = this.socket
    this.socket = null
    this.connecting = null
    if (socket) {
      socket.removeAllListeners()
      socket.destroy()
    }
    this.rejectPending(new DaemonRpcError('与 odela daemon 的连接已关闭'))
  }

  private rejectPending(error: Error): void {
    for (const [id, pending] of this.pending) {
      this.pending.delete(id)
      clearTimeout(pending.timer)
      pending.reject(error)
    }
  }

  private connect(): Promise<net.Socket> {
    if (this.socket && !this.socket.destroyed) return Promise.resolve(this.socket)
    if (this.connecting) return this.connecting
    const promise = new Promise<net.Socket>((resolve, reject) => {
      const socket = net.createConnection(this.endpoint)
      let connected = false
      let buffer = ''
      socket.setEncoding('utf8')

      const failConnect = (error: Error) => {
        if (connected) return
        connected = true
        this.connecting = null
        socket.removeAllListeners()
        socket.destroy()
        reject(error)
      }

      socket.once('connect', () => {
        if (connected) return
        connected = true
        this.socket = socket
        this.connecting = null
        resolve(socket)
      })
      socket.on('data', (chunk: string) => {
        buffer += chunk
        const drained = drainLines(buffer)
        buffer = drained.rest
        for (const line of drained.lines) this.handleLine(line)
      })
      socket.on('error', (error) => {
        if (!connected) {
          failConnect(new DaemonRpcError(describeSocketError(error)))
          return
        }
        if (this.socket === socket) this.socket = null
        this.rejectPending(new DaemonRpcError(describeSocketError(error)))
        socket.destroy()
      })
      socket.on('close', () => {
        if (!connected) {
          failConnect(new DaemonRpcError('与 odela daemon 的连接已关闭'))
          return
        }
        if (this.socket === socket) this.socket = null
        this.rejectPending(new DaemonRpcError('与 odela daemon 的连接已断开，请重试'))
      })
    })
    this.connecting = promise
    return promise
  }

  private handleLine(line: string): void {
    const incoming = parseJsonRpcLine(line)
    if (!incoming || incoming.kind !== 'response' || typeof incoming.id !== 'number') return
    const pending = this.pending.get(incoming.id)
    if (!pending) return
    this.pending.delete(incoming.id)
    clearTimeout(pending.timer)
    if (incoming.error) {
      const message = incoming.error.message?.trim() || 'daemon 返回了错误'
      pending.reject(new DaemonRpcError(message, incoming.error.code, incoming.error.data?.kind))
      return
    }
    pending.resolve(incoming.result)
  }
}
