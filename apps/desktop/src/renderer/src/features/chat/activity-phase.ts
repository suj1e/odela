export type ChatActivityPhase = 'pending-reply' | 'between-steps'

export interface ChatActivityInput {
  running: boolean
  error: boolean
  awaitingReply: boolean
  uiRequestCount: number
  hasAssistantMessage: boolean
  hasActiveText: boolean
  hasActiveThinking: boolean
  hasRunningTool: boolean
}

/**
 * Both waits mean the same thing on screen: the turn is running and nothing is
 * visibly streaming. Returns null whenever another surface already carries the
 * activity signal (stream caret, tool spinner, pending request card), so the
 * indicator never duplicates one.
 */
export function chatActivityPhase(input: ChatActivityInput): ChatActivityPhase | null {
  if (!input.running || input.error || input.uiRequestCount > 0) return null
  if (input.awaitingReply) return 'pending-reply'
  if (
    input.hasAssistantMessage &&
    !input.hasActiveText &&
    !input.hasActiveThinking &&
    !input.hasRunningTool
  ) {
    return 'between-steps'
  }
  return null
}
