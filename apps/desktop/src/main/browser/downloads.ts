import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { shell } from 'electron'
import type { DownloadItem, Session } from 'electron'
import type { BrowserDownload } from '../../shared/browser'
import { isInsideDirectory, sanitizeFilename, uniqueFilePath } from './download-paths'

const PROGRESS_THROTTLE_MS = 250

export class BrowserDownloads {
  readonly #directory: string
  readonly #onChange: (downloads: BrowserDownload[]) => void
  #items: BrowserDownload[] = []
  #detach: (() => void) | null = null

  constructor(directory: string, onChange: (downloads: BrowserDownload[]) => void) {
    this.#directory = resolve(directory)
    this.#onChange = onChange
  }

  attach(session: Session): void {
    const listener = (_event: Electron.Event, item: DownloadItem): void => this.#start(item)
    session.on('will-download', listener)
    this.#detach = () => session.off('will-download', listener)
  }

  detach(): void {
    this.#detach?.()
    this.#detach = null
  }

  list(): BrowserDownload[] {
    return this.#items.map((item) => ({ ...item }))
  }

  clear(): void {
    if (this.#items.length === 0) return
    this.#items = []
    this.#emit()
  }

  async open(id: string): Promise<void> {
    const item = this.#items.find((candidate) => candidate.id === id)
    if (!item) throw new Error(`unknown download ${id}`)
    if (item.state !== 'completed') throw new Error('download is not complete')

    const target = resolve(item.path)
    if (!isInsideDirectory(this.#directory, target)) {
      throw new Error('download path is outside the download directory')
    }
    if (!existsSync(target)) throw new Error('download file is missing')

    const error = await shell.openPath(target)
    if (error) throw new Error(error)
  }

  #start(item: DownloadItem): void {
    const id = randomUUID()
    const filename = sanitizeFilename(item.getFilename() || 'download')

    mkdirSync(this.#directory, { recursive: true })
    const path = uniqueFilePath(this.#directory, filename)
    item.setSavePath(path)

    const record: BrowserDownload = {
      id,
      filename,
      url: item.getURL(),
      path,
      state: 'progressing',
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes(),
      startedAt: Date.now()
    }
    this.#items = [record, ...this.#items]
    this.#emit()

    let lastEmit = 0
    item.on('updated', (_event, state) => {
      const current = this.#items.find((candidate) => candidate.id === id)
      if (!current) return
      current.receivedBytes = item.getReceivedBytes()
      current.totalBytes = item.getTotalBytes()
      current.state = state === 'interrupted' ? 'interrupted' : 'progressing'

      const now = Date.now()
      if (now - lastEmit < PROGRESS_THROTTLE_MS) return
      lastEmit = now
      this.#emit()
    })

    item.once('done', (_event, state) => {
      const current = this.#items.find((candidate) => candidate.id === id)
      if (!current) return
      current.state = state
      current.receivedBytes = item.getReceivedBytes()
      current.totalBytes = item.getTotalBytes()
      current.completedAt = Date.now()
      this.#emit()
    })
  }

  #emit(): void {
    this.#onChange(this.list())
  }
}
