import * as pdfjs from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.mjs?url'
import type { TabContext, TabHandle } from '../../api'

pdfjs.GlobalWorkerOptions.workerSrc = workerSrc

export async function mountPdf(
  container: HTMLElement,
  context: TabContext
): Promise<TabHandle> {
  const bytes = context.document?.bytes
  if (!bytes) throw new Error('PDF data is unavailable')

  const scroll = window.document.createElement('div')
  scroll.className = 'h-full overflow-auto bg-canvas p-6'
  const pages = window.document.createElement('div')
  pages.className = 'mx-auto flex w-full max-w-[980px] flex-col items-center gap-5'
  scroll.append(pages)
  container.append(scroll)

  const task = pdfjs.getDocument({ data: new Uint8Array(bytes) })
  const pdf = await task.promise
  let disposed = false
  const renderTasks: Array<{ cancel(): void }> = []

  try {
    const first = await pdf.getPage(1)
    const base = first.getViewport({ scale: 1 })
    const available = Math.max(320, scroll.clientWidth - 48)
    const scale = Math.min(2, available / base.width)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    for (let number = 1; number <= pdf.numPages; number += 1) {
      if (disposed) break
      const page = number === 1 ? first : await pdf.getPage(number)
      const viewport = page.getViewport({ scale })
      const frame = window.document.createElement('div')
      frame.className = 'relative w-full overflow-hidden rounded-sm bg-white shadow-[0_1px_4px_rgba(0,0,0,0.16)]'
      frame.style.maxWidth = `${viewport.width}px`
      const canvas = window.document.createElement('canvas')
      canvas.width = Math.floor(viewport.width * dpr)
      canvas.height = Math.floor(viewport.height * dpr)
      canvas.style.width = `${viewport.width}px`
      canvas.style.height = `${viewport.height}px`
      canvas.style.display = 'block'
      frame.append(canvas)
      pages.append(frame)
      const canvasContext = canvas.getContext('2d')
      if (!canvasContext) throw new Error('Unable to create PDF canvas')
      const renderTask = page.render({
        canvas,
        canvasContext,
        viewport,
        transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0]
      })
      renderTasks.push(renderTask)
      await renderTask.promise.catch((error: unknown) => {
        if (!disposed) throw error
      })
    }
  } catch (error) {
    if (!disposed) throw error
  }

  return {
    dispose() {
      disposed = true
      for (const renderTask of renderTasks) renderTask.cancel()
      scroll.remove()
      void task.destroy()
    }
  }
}
