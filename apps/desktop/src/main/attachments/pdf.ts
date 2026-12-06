import { ATTACHMENT_LIMITS } from '../../shared/attachments'

interface PdfTextItem {
  str?: string
}

/**
 * Extracts plain text from a PDF in the main process. The renderer never parses
 * documents, and the harness receives the text as a normal prompt block.
 */
export async function extractPdfText(data: Uint8Array): Promise<string> {
  // pdfjs is a sizeable parser that only runs for PDF attachments; lazy-load it
  // so the desktop main process does not pay for it on every launch.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const document = await getDocument({
    data,
    useSystemFonts: true
  }).promise

  try {
    const pageCount = Math.min(document.numPages, ATTACHMENT_LIMITS.maxPdfPages)
    const pages: string[] = []
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await document.getPage(pageNumber)
      const content = await page.getTextContent()
      const text = content.items
        .map((item) => (item as PdfTextItem).str ?? '')
        .filter(Boolean)
        .join(' ')
      if (text.trim()) pages.push(text.trim())
      page.cleanup()
    }
    if (document.numPages > pageCount) {
      pages.push(`[PDF truncated after ${pageCount} pages]`)
    }
    return pages.join('\n\n')
  } finally {
    await document.cleanup()
  }
}
