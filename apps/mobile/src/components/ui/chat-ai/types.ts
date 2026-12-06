import type { FileUIPart } from 'ai'

import type { ChatUIMessage } from '@/workspace/message-adapter'

export type { ChatUIMessage }

export type ChatPart = ChatUIMessage['parts'][number]

export const isToolPart = (
  part: ChatPart,
): part is Extract<ChatPart, { type: 'data-tool' }> => part.type === 'data-tool'

export const isFilePart = (part: ChatPart): part is FileUIPart => part.type === 'file'
