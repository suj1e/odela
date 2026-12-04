import { renderAsync } from 'docx-preview'
import type { TabContext, TabHandle } from '../../api'
import './DocxViewer.css'

export async function mountDocx(
  container: HTMLElement,
  context: TabContext
): Promise<TabHandle> {
  const bytes = context.document?.bytes
  if (!bytes) throw new Error('DOCX data is unavailable')

  const scroll = window.document.createElement('div')
  scroll.className = 'odela-docx-scroll'
  const pages = window.document.createElement('div')
  pages.className = 'odela-docx-pages'
  scroll.append(pages)
  container.append(scroll)

  let disposed = false
  try {
    await renderAsync(bytes, pages, undefined, {
      className: 'docx',
      inWrapper: true,
      breakPages: true,
      renderHeaders: true,
      renderFooters: true
    })
  } catch (error) {
    scroll.remove()
    throw error
  }

  return {
    dispose() {
      if (disposed) return
      disposed = true
      scroll.remove()
    }
  }
}
