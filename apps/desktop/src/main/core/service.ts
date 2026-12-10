import { EventEmitter } from 'node:events'
import type { ModelPickerResult } from '../../shared/chat'
import type { SubagentMessagesResult } from '../../shared/ipc'
import type {
  PromptImage,
  WorkspaceAuthAccount,
  WorkspaceAuthProvider,
  WorkspaceBtwRecord,
  WorkspaceSession,
  WorkspaceSessionTree,
  WorkspaceSnapshot,
  WorkspaceUiAnswer
} from '../../shared/protocol'
import { type CoreClient, type CoreEventFrame } from './client'
import { connectCore, stopRunningCore } from './connect'

export type CoreServiceStatus = 'connecting' | 'connected' | 'unavailable'

export class CoreService {
  readonly #events = new EventEmitter()
  readonly #expectedVersion?: string
  #client: CoreClient | null = null
  #status: CoreServiceStatus = 'unavailable'
  #closed = false
  #reconnectAttempted = false

  constructor(expectedVersion?: string) {
    this.#expectedVersion = expectedVersion
  }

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
      const client = await connectCore(this.#expectedVersion)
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

  async refreshSession(sessionId: string): Promise<WorkspaceSnapshot> {
    const result = await this.request<{ snapshot: WorkspaceSnapshot }>({
      type: 'session.refresh',
      sessionId
    })
    return result.snapshot
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.request({ type: 'session.delete', sessionId })
  }

  async archiveSession(sessionId: string): Promise<void> {
    await this.request({ type: 'session.archive', sessionId })
  }

  async markSeen(sessionId: string, completionSeq: number): Promise<void> {
    await this.request({ type: 'session.seen', sessionId, completionSeq })
  }

  async listSessions(cwd?: string): Promise<WorkspaceSession[]> {
    const result = await this.request<{ sessions: WorkspaceSession[] }>({
      type: 'session.list',
      ...(cwd ? { cwd } : {})
    })
    return result.sessions
  }

  async createSession(
    harnessId: 'pi',
    cwd: string,
    model?: string,
    approvalMode?: string
  ): Promise<WorkspaceSession> {
    const result = await this.request<{ session: WorkspaceSession }>(
      {
        type: 'session.open',
        harnessId,
        cwd,
        ...(model ? { model } : {}),
        ...(approvalMode ? { approvalMode } : {})
      },
      60_000
    )
    return result.session
  }

  async openSession(session: WorkspaceSession): Promise<WorkspaceSnapshot> {
    const current = await this.snapshot(session.id)
    if (current.session.connected) {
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
    streamingBehavior?: 'steer' | 'followUp',
    replace?: boolean
  ): Promise<void> {
    await this.request({
      type: 'prompt',
      sessionId,
      text,
      ...(images?.length ? { images } : {}),
      ...(streamingBehavior ? { streamingBehavior } : {}),
      ...(replace ? { replace: true } : {})
    })
  }

  async abort(sessionId: string, turnId?: string): Promise<void> {
    await this.request({ type: 'abort', sessionId, ...(turnId ? { turnId } : {}) })
  }

  async modelPicker(sessionId: string, query?: string, limit?: number): Promise<ModelPickerResult> {
    return this.request<ModelPickerResult>({
      type: 'model.picker',
      sessionId,
      ...(query ? { query } : {}),
      ...(limit ? { limit } : {})
    })
  }

  async setModel(sessionId: string, model: string): Promise<void> {
    await this.request({ type: 'model.set', sessionId, model })
  }

  async setThinking(sessionId: string, level: string): Promise<void> {
    await this.request({ type: 'thinking.set', sessionId, level })
  }

  async subagentControl(
    sessionId: string,
    subagentId: string,
    op: 'cancel' | 'steer',
    message?: string
  ): Promise<void> {
    await this.request({
      type: 'subagent.control',
      sessionId,
      subagentId,
      op,
      ...(message ? { message } : {})
    })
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

  async branch(sessionId: string, entryId: string): Promise<void> {
    await this.request({ type: 'session.branch', sessionId, entryId })
  }

  async fork(sessionId: string, entryId: string): Promise<void> {
    await this.request({ type: 'session.fork', sessionId, entryId })
  }

  async label(sessionId: string, entryId: string, label: string): Promise<void> {
    await this.request({ type: 'session.label', sessionId, entryId, label })
  }

  async rename(sessionId: string, title: string): Promise<void> {
    await this.request({ type: 'session.rename', sessionId, title })
  }

  async setApproval(sessionId: string, mode: string): Promise<void> {
    await this.request({ type: 'session.approval', sessionId, mode })
  }

  async sessionControl(
    sessionId: string,
    op: string,
    enabled?: boolean,
    mode?: string
  ): Promise<void> {
    await this.request({
      type: 'session.control',
      sessionId,
      op,
      ...(enabled !== undefined ? { enabled } : {}),
      ...(mode ? { mode } : {})
    })
  }

  async hostToolResult(
    sessionId: string,
    requestId: string,
    content: Array<{ type: 'text'; text: string }>,
    isError: boolean
  ): Promise<void> {
    await this.request({
      type: 'host.tool.result',
      sessionId,
      requestId,
      content,
      ...(isError ? { isError: true } : {})
    })
  }

  async hostUriResult(
    sessionId: string,
    requestId: string,
    result: { content?: string; contentType?: string; isError?: boolean; error?: string }
  ): Promise<void> {
    await this.request({
      type: 'host.uri.result',
      sessionId,
      requestId,
      ...result
    })
  }

  async setTodos(
    sessionId: string,
    phases: Array<{ name: string; tasks: Array<{ content: string; status: string; blocker?: string }> }>
  ): Promise<void> {
    await this.request({ type: 'session.todos', sessionId, phases })
  }

  async sessionShell(
    sessionId: string,
    op: 'run' | 'abort',
    command?: string,
    excludeFromContext?: boolean
  ): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>(
      {
        type: 'session.shell',
        sessionId,
        op,
        ...(command ? { command } : {}),
        ...(excludeFromContext ? { excludeFromContext: true } : {})
      },
      op === 'run' ? 0 : undefined
    )
  }

  async sessionQuery(
    sessionId: string,
    op: string,
    options?: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>({
      type: 'session.query',
      sessionId,
      op,
      ...(options ?? {})
    })
  }

  async compact(sessionId: string, customInstructions?: string): Promise<void> {
    await this.request({
      type: 'session.compact',
      sessionId,
      ...(customInstructions ? { customInstructions } : {})
    })
  }

  async goal(
    sessionId: string,
    op: 'get' | 'create' | 'resume' | 'pause' | 'drop',
    objective?: string,
    tokenBudget?: number
  ): Promise<void> {
    await this.request({
      type: 'goal',
      sessionId,
      op,
      ...(objective ? { objective } : {}),
      ...(tokenBudget ? { tokenBudget } : {})
    })
  }

  async btwAsk(sessionId: string, question: string, recordId?: string): Promise<void> {
    await this.request({
      type: 'btw.ask',
      sessionId,
      question,
      ...(recordId ? { recordId } : {})
    })
  }

  async btwCancel(sessionId: string, recordId?: string): Promise<void> {
    await this.request({
      type: 'btw.cancel',
      sessionId,
      ...(recordId ? { recordId } : {})
    })
  }

  async btwHistory(sessionId: string): Promise<WorkspaceBtwRecord[]> {
    const records: WorkspaceBtwRecord[] = []
    const off = this.onEvent((event) => {
      if (event.type === 'btw.record' && event.sessionId === sessionId) {
        const record = (event as { record?: WorkspaceBtwRecord }).record
        if (record) records.push(record)
      }
    })
    try {
      await this.request({ type: 'btw.history', sessionId })
    } finally {
      off()
    }
    return records
  }

  async authProviders(sessionId: string): Promise<WorkspaceAuthProvider[]> {
    const result = await this.request<{ providers: WorkspaceAuthProvider[] }>({
      type: 'auth.providers',
      sessionId
    })
    return result.providers
  }

  async authLogin(sessionId: string, providerId: string): Promise<void> {
    await this.request({ type: 'auth.login', sessionId, providerId })
  }

  async authAccounts(sessionId: string, providerId?: string): Promise<WorkspaceAuthAccount[]> {
    const result = await this.request<{ accounts: WorkspaceAuthAccount[] }>({
      type: 'auth.accounts',
      sessionId,
      ...(providerId ? { providerId } : {})
    })
    return result.accounts
  }

  async authLogout(sessionId: string, providerId: string, credentialId: number): Promise<void> {
    await this.request({ type: 'auth.logout', sessionId, providerId, credentialId })
  }

  async predictWord(sessionId: string, text: string, cursor: number): Promise<string> {
    const result = await this.request<{ suffix: string }>({
      type: 'predict_word',
      sessionId,
      text,
      cursor
    })
    return result.suffix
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

  /**
   * Closes the client and stops the daemon so an installer can replace
   * `odela-core.exe`. Only updates use this; normal window close keeps core.
   */
  async shutdown(): Promise<void> {
    this.close()
    await stopRunningCore()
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
