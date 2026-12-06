import { ipcMain } from 'electron'
import {
  ATTACHMENTS_IPC,
  type PreparedPromptAttachments,
  type PromptAttachmentInput
} from '../../shared/attachments'
import type { AttachmentsService } from './service'

export function registerAttachmentsIpc(service: AttachmentsService): void {
  ipcMain.handle(
    ATTACHMENTS_IPC.prepare,
    (_event, attachments: PromptAttachmentInput[]): Promise<PreparedPromptAttachments> =>
      service.prepare(attachments)
  )
}
