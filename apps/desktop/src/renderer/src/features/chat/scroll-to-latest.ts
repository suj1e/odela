export function scrollToLatest(): void {
  const viewport = document.querySelector<HTMLElement>('[data-slot="message-scroller-viewport"]')
  if (!viewport) return
  requestAnimationFrame(() => {
    viewport.scrollTop = viewport.scrollHeight
  })
}
