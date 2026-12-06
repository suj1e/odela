import { ipcRenderer } from 'electron'
import {
  ATTACHMENTS_IPC,
  type AttachmentsApi,
  type PreparedPromptAttachments,
  type PromptAttachmentInput
} from '../shared/attachments'

export const attachmentsApi: AttachmentsApi = {
  prepare: (attachments: PromptAttachmentInput[]) =>
    ipcRenderer.invoke(
      ATTACHMENTS_IPC.prepare,
      attachments
    ) as Promise<PreparedPromptAttachments>
}
