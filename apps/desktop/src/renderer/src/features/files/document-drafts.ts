export interface DocumentDraft {
  content: string
  saved: string
}

const drafts = new Map<string, DocumentDraft>()

export function documentDraft(path: string): DocumentDraft | undefined {
  return drafts.get(path)
}

export function setDocumentDraft(path: string, draft: DocumentDraft): void {
  drafts.set(path, draft)
}

export function clearDocumentDraft(path: string): void {
  drafts.delete(path)
}
