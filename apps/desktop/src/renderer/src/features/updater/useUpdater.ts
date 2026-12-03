import { useEffect, useRef, useState } from 'react'
import type { UpdaterState } from '@shared/updater'

/** Owns the updater state machine for the sidebar indicator and confirmation dialog. */
export function useUpdater(): {
  state: UpdaterState
  open: boolean
  setOpen: (open: boolean) => void
  confirm: () => Promise<void>
  retry: () => Promise<void>
} {
  const [state, setState] = useState<UpdaterState>({ status: 'idle', version: '0.0.0' })
  const [open, setOpen] = useState(false)
  const installAfterDownload = useRef(false)

  useEffect(() => {
    const update = (next: UpdaterState): void => setState(next)
    void window.odela.updater.getStatus().then(update)
    return window.odela.updater.onStatus(update)
  }, [])

  useEffect(() => {
    if (state.status !== 'downloaded' || !installAfterDownload.current || state.manual) return
    installAfterDownload.current = false
    void window.odela.updater.install()
  }, [state.manual, state.status])

  async function confirm(): Promise<void> {
    if (state.manual) return
    if (state.status === 'available') {
      installAfterDownload.current = true
      await window.odela.updater.download()
    } else if (state.status === 'downloaded') {
      await window.odela.updater.install()
    }
  }

  async function retry(): Promise<void> {
    await window.odela.updater.check()
  }

  return { state, open, setOpen, confirm, retry }
}
