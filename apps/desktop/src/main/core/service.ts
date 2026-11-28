import { EventEmitter } from 'node:events'
import type { ModelPickerResult } from '../../shared/chat'
import type { SubagentMessagesResult } from '../../shared/ipc'
import type {
  PromptImage,
  WorkspaceSession,
  WorkspaceSessionTree,
  WorkspaceSnapshot,
  WorkspaceUiAnswer
} from '../../shared/protocol'
import { type CoreClient, type CoreEventFrame } from './client'
import { connectCore } from './connect'

export type CoreServiceStatus = 'connecting' | 'connected' | 'unavailable'

export class CoreService {
  readonly #events = new EventEmitter()
  #client: CoreClient | null = null
  #status: CoreServiceStatus = 'unavailable'
  #closed = false
  #reconnectAttempted = false

  get status(): CoreServiceStatus {
    return this.#status
  }

  get client(): CoreClient | null {
    return this.#client
  }

  async start(): Promise<void> {
    if (this.#client) return
    this.#setStatus('connecting')

    try {
      const client = await connectCore()
      if (this.#closed) {
        client.close()
        return
      }

      this.#client = client
      this.#setStatus('connected')
      this.#reconnectAttempted = false

      client.onEvent((event) => this.#events.emit('event', event))
      client.onClose((error) => this.#handleClose(error))
    } catch (error) {
      this.#setStatus('unavailable')
      throw error
    }
  }

  async request<T = unknown>(command: Parameters<CoreClient['request']>[0], timeoutMs?: number): Promise<T> {
    const client = this.#client
    if (!client) throw new Error('core is not connected')
    return client.request<T>(command, timeoutMs)
  }

  async snapshot(sessionId: string): Promise<WorkspaceSnapshot> {
    const result = await this.request<{ snapshot: WorkspaceSnapshot }>({
      type: 'session.get',
      sessionId
    })
    return result.snapshot
  }

  async listSessions(cwd?: string): Promise<WorkspaceSession[]> {
    const result = await this.request<{ sessions: WorkspaceSession[] }>({
      type: 'session.list',
      ...(cwd ? { cwd } : {})
    })
    return result.sessions
  }

  async openSession(session: WorkspaceSession): Promise<WorkspaceSnapshot> {
    const current = await this.snapshot(session.id)
    if (current.session.status !== 'disconnected' && current.session.status !== 'failed') {
      return current
    }
    if (!session.nativeSessionFile) return current

    const opened = await this.request<{ snapshot: WorkspaceSnapshot }>(
      {
        type: 'session.open',
        harnessId: session.harnessId,
        cwd: session.cwd,
        sessionFile: session.nativeSessionFile,
        ...(session.model ? { model: session.model } : {})
      },
      60_000
    )
    return opened.snapshot
  }

  async prompt(
    sessionId: string,
    text: string,
    images?: PromptImage[],
    streamingBehavior?: 'steer' | 'followUp'
  ): Promise<void> {
    await this.request({
      type: 'prompt',
      sessionId,
      text,
      ...(images?.length ? { images } : {}),
      ...(streamingBehavior ? { streamingBehavior } : {})
    })
  }

  async abort(sessionId: string, turnId?: string): Promise<void> {
    await this.request({ type: 'abort', sessionId, ...(turnId ? { turnId } : {}) })
  }

  async modelPicker(sessionId: string, query?: string): Promise<ModelPickerResult> {
    return this.request<ModelPickerResult>({
      type: 'model.picker',
      sessionId,
      ...(query ? { query } : {})
    })
  }

  async setModel(sessionId: string, model: string): Promise<void> {
    await this.request({ type: 'model.set', sessionId, model })
  }

  async setThinking(sessionId: string, level: string): Promise<void> {
    await this.request({ type: 'thinking.set', sessionId, level })
  }

  async subagentMessages(
    sessionId: string,
    subagentId: string,
    sessionFile?: string
  ): Promise<SubagentMessagesResult> {
    return this.request<SubagentMessagesResult>({
      type: 'subagent.messages',
      sessionId,
      subagentId,
      ...(sessionFile ? { sessionFile } : {})
    })
  }

  async tree(sessionId: string): Promise<WorkspaceSessionTree> {
    return this.request<WorkspaceSessionTree>({ type: 'session.tree', sessionId })
  }

  async navigate(sessionId: string, entryId: string): Promise<void> {
    await this.request({ type: 'session.navigate', sessionId, entryId })
  }

  async queue(
    action: 'remove' | 'promote' | 'clear',
    sessionId: string,
    queue?: 'steering' | 'followUp',
    message?: string
  ): Promise<void> {
    if (action === 'clear') {
      await this.request({ type: 'queue.clear', sessionId })
      return
    }
    if (!message) throw new Error('queue message is required')
    if (action === 'promote') {
      await this.request({ type: 'queue.promote', sessionId, message })
      return
    }
    if (!queue) throw new Error('queue name is required')
    await this.request({ type: 'queue.remove', sessionId, queue, message })
  }

  async respondUi(
    sessionId: string,
    requestId: string,
    action: 'submit' | 'cancel',
    answer?: WorkspaceUiAnswer,
    value?: Record<string, unknown>
  ): Promise<void> {
    await this.request({
      type: 'ui.response',
      sessionId,
      requestId,
      action,
      ...(answer !== undefined ? { answer } : {}),
      ...(value !== undefined ? { value } : {})
    })
  }

  onEvent(listener: (event: CoreEventFrame) => void): () => void {
    this.#events.on('event', listener)
    return () => this.#events.off('event', listener)
  }

  onStatus(listener: (status: CoreServiceStatus) => void): () => void {
    this.#events.on('status', listener)
    return () => this.#events.off('status', listener)
  }

  close(): void {
    this.#closed = true
    this.#client?.close()
    this.#client = null
    this.#setStatus('unavailable')
  }

  #handleClose(error: Error): void {
    if (this.#closed) return
    this.#client = null
    this.#setStatus('unavailable')

    if (this.#reconnectAttempted) return
    this.#reconnectAttempted = true
    setTimeout(() => {
      void this.start().catch((reconnectError: unknown) => {
        console.error('[core] reconnect failed', reconnectError, error)
      })
    }, 1_000)
  }

  #setStatus(status: CoreServiceStatus): void {
    if (this.#status === status) return
    this.#status = status
    this.#events.emit('status', status)
  }
}
