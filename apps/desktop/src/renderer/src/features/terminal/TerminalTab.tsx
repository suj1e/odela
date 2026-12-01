import { useEffect, useRef } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal as XTerm } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'

export function TerminalTab({
  root,
  active
}: {
  root: string
  active: boolean
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<XTerm | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const idRef = useRef<string | null>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const term = new XTerm({
      cursorBlink: true,
      fontSize: 12,
      fontFamily:
        'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
      theme: readTerminalTheme()
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(container)
    termRef.current = term
    fitRef.current = fit

    const applyTheme = (): void => {
      term.options.theme = readTerminalTheme()
      term.refresh(0, term.rows - 1)
    }
    const themeObserver = new MutationObserver(applyTheme)
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

    const dataDisposable = term.onData((data) => {
      if (idRef.current) void window.odela.terminal.input(idRef.current, data)
    })
    const offData = window.odela.terminal.onData((event) => {
      if (event.id === idRef.current) term.write(event.data)
    })
    const offExit = window.odela.terminal.onExit((event) => {
      if (event.id === idRef.current) {
        idRef.current = null
        term.write(`\r\n[process exited ${event.exitCode}]\r\n`)
      }
    })

    const resize = (): void => {
      if (!container.offsetWidth || !container.offsetHeight) return
      fit.fit()
      if (idRef.current) {
        void window.odela.terminal.resize(idRef.current, term.cols, term.rows)
      }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(container)

    void window.odela.terminal
      .create(root, term.cols || 80, term.rows || 24)
      .then((id) => {
        idRef.current = id
        resize()
        if (active) term.focus()
      })
      .catch((error: unknown) => {
        term.write(`\r\n[terminal unavailable: ${String(error)}]\r\n`)
      })

    return () => {
      observer.disconnect()
      themeObserver.disconnect()
      dataDisposable.dispose()
      offData()
      offExit()
      if (idRef.current) void window.odela.terminal.close(idRef.current)
      idRef.current = null
      term.dispose()
      termRef.current = null
      fitRef.current = null
    }
  }, [root])

  useEffect(() => {
    if (!active) return
    const container = containerRef.current
    const term = termRef.current
    const fit = fitRef.current
    if (!container || !term || !fit) return
    if (!container.offsetWidth || !container.offsetHeight) return
    fit.fit()
    if (idRef.current) {
      void window.odela.terminal.resize(idRef.current, term.cols, term.rows)
    }
    term.focus()
  }, [active])

  return (
    <div className="h-full min-h-0 bg-terminal p-2">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  )
}

function readTerminalTheme(): {
  background: string
  foreground: string
  cursor: string
  selectionBackground: string
} {
  const styles = getComputedStyle(document.documentElement)
  const read = (name: string): string => styles.getPropertyValue(name).trim()
  return {
    background: read('--terminal-background') || 'transparent',
    foreground: read('--terminal-foreground') || 'currentColor',
    cursor: read('--terminal-cursor') || 'currentColor',
    selectionBackground: read('--terminal-selection') || 'transparent'
  }
}
