const MAX_TEXT = 2000
const MAX_STACK = 4000

export const RENDERER_RELOAD_WINDOW_MS = 60_000
export const MAX_RENDERER_RELOADS = 2

export interface ErrorDetails {
  name?: string
  message: string
  stack?: string
}

export function errorDetails(value: unknown): ErrorDetails {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message.slice(0, MAX_TEXT),
      ...(value.stack ? { stack: value.stack.slice(0, MAX_STACK) } : {})
    }
  }
  return {
    message:
      typeof value === 'string' ? value.slice(0, MAX_TEXT) : (safeJson(value) ?? String(value))
  }
}

function safeJson(value: unknown): string | null {
  try {
    return JSON.stringify(value)?.slice(0, MAX_TEXT) ?? null
  } catch {
    return null
  }
}

/** Logs only the protocol and host; paths and query strings can hold user data. */
export function urlOrigin(value: string): string {
  try {
    const url = new URL(value)
    return `${url.protocol}//${url.host}`
  } catch {
    return 'invalid'
  }
}

export function shouldReloadRenderer(now: number, lastReloadAt: number, attempts: number): boolean {
  if (attempts < MAX_RENDERER_RELOADS) return true
  return now - lastReloadAt > RENDERER_RELOAD_WINDOW_MS
}
