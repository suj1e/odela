import ky, { HTTPError } from 'ky'
import { z } from 'zod'

import type { PairPayload } from './pair'
import {
  PROTOCOL_VERSION,
  ResponseSchema,
  DirectoryListResultSchema,
  HarnessListResultSchema,
  DirectoryCreatedResultSchema,
  SessionGetResultSchema,
  SessionListResultSchema,
  SessionOpenResultSchema,
  type CommandInput,
  type DirectoryCreatedResult,
  type DirectoryListResult,
  type HarnessListResult,
  type SessionGetResult,
  type SessionListResult,
  type SessionOpenResult,
  type UiAnswer,
  type WorkspaceCommand,
} from './types'

export class WorkspaceClientError extends Error {
  readonly code: string
  readonly retryable: boolean

  constructor(message: string, code = 'internal', retryable = true) {
    super(message)
    this.name = 'WorkspaceClientError'
    this.code = code
    this.retryable = retryable
  }
}

let commandCounter = 0

const nextCommandId = (): string => {
  commandCounter = (commandCounter + 1) % 1_000_000
  return `mob-${Date.now().toString(36)}-${commandCounter.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`
}

const messageOf = (error: unknown): string => {
  if (error instanceof WorkspaceClientError) return error.message
  if (error instanceof Error) {
    // ky network failures usually have a generic message; keep it terse and
    // never include request headers or the pairing token.
    return error.message || 'Network request failed.'
  }
  return 'Network request failed.'
}

/** One typed HTTP client for the shared workspace RPC endpoint. */
export class WorkspaceClient {
  readonly baseUrl: string
  private readonly token: string
  private readonly http = ky.create({ retry: 0, timeout: 20_000 })

  constructor(pair: Pick<PairPayload, 'baseUrl' | 'token'>) {
    this.baseUrl = pair.baseUrl.replace(/\/+$/, '')
    this.token = pair.token
  }

  private command(input: CommandInput): WorkspaceCommand {
    return {
      ...input,
      id: nextCommandId(),
      protocolVersion: PROTOCOL_VERSION,
    }
  }

  async rpc<T>(input: CommandInput, resultSchema: z.ZodType<T>): Promise<T> {
    const command = this.command(input)
    let response: Response
    try {
      response = await this.http.post(`${this.baseUrl}/rpc`, {
        json: command,
        headers: { Authorization: `Bearer ${this.token}` },
      })
    } catch (error) {
      if (error instanceof HTTPError) {
        const payload = await error.response.json().catch(() => null)
        const parsed = ResponseSchema.safeParse(payload)
        if (parsed.success && parsed.data.error) {
          throw new WorkspaceClientError(
            parsed.data.error.message,
            parsed.data.error.code,
            parsed.data.error.retryable,
          )
        }
        throw new WorkspaceClientError(
          `Relay rejected the request (HTTP ${error.response.status}).`,
          error.response.status === 401 ? 'unauthorized' : 'internal',
          false,
        )
      }
      throw new WorkspaceClientError(messageOf(error), 'harness_unavailable', true)
    }

    const payload = await response.json().catch(() => null)
    const parsed = ResponseSchema.safeParse(payload)
    if (!parsed.success) {
      throw new WorkspaceClientError('Relay returned a malformed workspace response.', 'internal', false)
    }
    if (!parsed.data.ok) {
      const failure = parsed.data.error
      throw new WorkspaceClientError(
        failure?.message ?? 'Workspace command failed.',
        failure?.code ?? 'internal',
        failure?.retryable ?? false,
      )
    }
    const result = resultSchema.safeParse(parsed.data.result)
    if (!result.success) {
      throw new WorkspaceClientError('Workspace response had an unexpected shape.', 'internal', false)
    }
    return result.data
  }

  listSessions(cwd?: string): Promise<SessionListResult> {
    return this.rpc(
      cwd ? { type: 'session.list', cwd } : { type: 'session.list' },
      SessionListResultSchema,
    )
  }

  openSession(input: {
    harnessId: string
    cwd: string
    model?: string
  }): Promise<SessionOpenResult> {
    return this.rpc(
      {
        type: 'session.open',
        harnessId: input.harnessId,
        cwd: input.cwd,
        ...(input.model ? { model: input.model } : {}),
      },
      SessionOpenResultSchema,
    )
  }

  listHarnesses(): Promise<HarnessListResult> {
    return this.rpc({ type: 'harness.list' }, HarnessListResultSchema)
  }

  listDirectories(path?: string): Promise<DirectoryListResult> {
    return this.rpc(
      path ? { type: 'workspace.dirs', path } : { type: 'workspace.dirs' },
      DirectoryListResultSchema,
    )
  }

  createDirectory(path: string, name: string): Promise<DirectoryCreatedResult> {
    return this.rpc(
      { type: 'workspace.mkdir', path, name },
      DirectoryCreatedResultSchema,
    )
  }

  getSession(sessionId: string): Promise<SessionGetResult> {
    return this.rpc({ type: 'session.get', sessionId }, SessionGetResultSchema)
  }

  markSeen(sessionId: string, completionSeq: number): Promise<unknown> {
    return this.rpc({ type: 'session.seen', sessionId, completionSeq }, z.unknown())
  }

  sendPrompt(sessionId: string, text: string): Promise<unknown> {
    return this.rpc({ type: 'prompt', sessionId, text }, z.unknown())
  }

  abort(sessionId: string, turnId?: string): Promise<unknown> {
    return this.rpc(turnId ? { type: 'abort', sessionId, turnId } : { type: 'abort', sessionId }, z.unknown())
  }

  respondToUi(
    sessionId: string,
    requestId: string,
    action: 'submit' | 'cancel',
    answer?: UiAnswer,
  ): Promise<unknown> {
    return this.rpc(
      {
        type: 'ui.response',
        sessionId,
        requestId,
        action,
        ...(answer === undefined ? {} : { answer }),
      },
      z.unknown(),
    )
  }

  eventSocketUrl(): string {
    const wsBase = this.baseUrl.replace(/^http/i, 'ws')
    return `${wsBase}/events?token=${encodeURIComponent(this.token)}`
  }
}

export const errorMessage = messageOf
