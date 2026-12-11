import { BrowserWindow, dialog, nativeImage } from 'electron'
import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, rename, rm, stat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import {
  DEFAULT_SETTINGS,
  type BackgroundImage,
  type BackgroundSettings,
  type DesktopSettings
} from '../../shared/settings'
import type { SettingsStore } from '../settings/store'
import { resolveBackgroundFile } from './paths'

const MAX_BYTES = 20 * 1024 * 1024
const MAX_DIMENSION = 8192
const ALLOWED_EXTENSIONS: Record<string, true> = { '.png': true, '.jpg': true, '.jpeg': true }

export class BackgroundService {
  readonly #root: string
  readonly #store: SettingsStore

  constructor(root: string, store: SettingsStore) {
    this.#root = root
    this.#store = store
  }

  async choose(window: BrowserWindow | null): Promise<DesktopSettings | null> {
    const options = {
      title: 'Choose a background image',
      properties: ['openFile' as const],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }]
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    const source = result.canceled ? null : (result.filePaths[0] ?? null)
    return source ? this.#adopt(source) : null
  }

  async remove(): Promise<DesktopSettings> {
    const current = await this.#store.get()
    const old = current.background.image
    const nextBackground: BackgroundSettings = {
      ...current.background,
      mode: 'native',
      image: null
    }
    const next = await this.#store.update({ background: nextBackground })
    await this.#removeImage(old)
    return next
  }

  async reset(): Promise<DesktopSettings> {
    const current = await this.#store.get()
    const old = current.background.image
    const next = await this.#store.update({ background: DEFAULT_SETTINGS.background })
    await this.#removeImage(old)
    return next
  }

  imagePath(image: BackgroundImage): string | null {
    return this.filePath(image.id, image.file)
  }

  filePath(id: string, file: string): string | null {
    return resolveBackgroundFile(this.#root, id, file)
  }

  async #adopt(source: string): Promise<DesktopSettings> {
    const extension = extname(source).toLowerCase()
    if (!ALLOWED_EXTENSIONS[extension]) throw new Error('Use a PNG or JPEG image.')
    const info = await stat(source)
    if (!info.isFile() || info.size > MAX_BYTES) {
      throw new Error('The image must be smaller than 20 MB.')
    }
    const image = nativeImage.createFromPath(source)
    if (image.isEmpty()) throw new Error('The file is not a readable image.')
    const size = image.getSize()
    if (size.width > MAX_DIMENSION || size.height > MAX_DIMENSION) {
      throw new Error('The image must be 8192px or smaller on each side.')
    }

    const current = await this.#store.get()
    const old = current.background.image
    const id = `bg_${randomUUID().replace(/-/g, '')}`
    const file = `image${extension === '.jpeg' ? '.jpg' : extension}`
    const directory = join(this.#root, id)
    const target = join(directory, file)
    const temporary = join(directory, `.${file}.${process.pid}.tmp`)
    await mkdir(directory, { recursive: true, mode: 0o700 })
    try {
      await copyFile(source, temporary)
      await rename(temporary, target)
    } catch (error) {
      await rm(directory, { recursive: true, force: true }).catch(() => undefined)
      throw error
    }

    const nextImage: BackgroundImage = {
      id,
      file,
      fit: 'cover',
      focal: 'center'
    }
    try {
      const next = await this.#store.update({
        background: { ...current.background, mode: 'image', image: nextImage }
      })
      await this.#removeImage(old)
      return next
    } catch (error) {
      await rm(directory, { recursive: true, force: true }).catch(() => undefined)
      throw error
    }
  }

  async #removeImage(image: BackgroundImage | null): Promise<void> {
    if (!image) return
    const directory = join(this.#root, image.id)
    await rm(directory, { recursive: true, force: true }).catch(() => undefined)
  }
}
