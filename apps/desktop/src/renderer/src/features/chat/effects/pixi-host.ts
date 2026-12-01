import type * as Pixi from 'pixi.js'

type PixiModule = typeof Pixi

export interface EffectsScene {
  container: Pixi.Container
  resize: (width: number, height: number) => void
  update: (deltaMS: number) => void
  destroy: () => void
}

interface PixiContext {
  app: Pixi.Application
  pixi: PixiModule
}

class PixiEffectsHost {
  #context: PixiContext | null = null
  #initPromise: Promise<PixiContext | null> | null = null
  #scene: EffectsScene | null = null
  #container: HTMLElement | null = null
  #observer: ResizeObserver | null = null
  #generation = 0
  #failed = false

  async mount<S extends EffectsScene>(
    container: HTMLElement,
    factory: (app: Pixi.Application, pixi: PixiModule) => S,
    options: { maxFPS?: number } = {}
  ): Promise<S | null> {
    const generation = ++this.#generation
    this.#teardown()
    const context = await this.#ensure()
    if (!context || generation !== this.#generation) return null

    this.#container = container
    const canvas = context.app.canvas
    canvas.setAttribute('aria-hidden', 'true')
    canvas.style.pointerEvents = 'none'
    canvas.style.display = 'block'
    canvas.style.width = '100%'
    canvas.style.height = '100%'
    container.appendChild(canvas)

    try {
      const scene = factory(context.app, context.pixi)
      context.app.stage.addChild(scene.container)
      this.#scene = scene
    } catch (error) {
      console.warn('[model-picker] Pixi scene failed', error)
      this.#teardown()
      return null
    }

    this.#resize()
    this.#observer = new ResizeObserver(() => this.#resize())
    this.#observer.observe(container)
    document.addEventListener('visibilitychange', this.#onVisibility)
    canvas.addEventListener('webglcontextlost', this.#onContextLost)
    context.app.ticker.add(this.#tick)
    context.app.ticker.maxFPS = options.maxFPS ?? 60
    if (!document.hidden) context.app.start()
    return this.#scene as S
  }

  release(): void {
    this.#generation += 1
    this.#teardown()
  }

  #ensure(): Promise<PixiContext | null> {
    if (this.#context) return Promise.resolve(this.#context)
    if (this.#failed) return Promise.resolve(null)
    if (this.#initPromise) return this.#initPromise
    this.#initPromise = Promise.all([import('pixi.js/unsafe-eval'), import('pixi.js')])
      .then(async ([, pixi]) => {
        const app = new pixi.Application()
        await app.init({
          preference: 'webgl',
          powerPreference: 'high-performance',
          backgroundAlpha: 0,
          antialias: true,
          autoDensity: true,
          autoStart: false,
          resolution: Math.min(window.devicePixelRatio || 1, 2)
        })
        this.#context = { app, pixi }
        return this.#context
      })
      .catch((error: unknown) => {
        console.warn('[model-picker] Pixi effects unavailable', error)
        this.#failed = true
        return null
      })
      .finally(() => {
        this.#initPromise = null
      })
    return this.#initPromise
  }

  #tick = (ticker: Pixi.Ticker): void => {
    this.#scene?.update(ticker.deltaMS)
  }

  #resize(): void {
    const context = this.#context
    const container = this.#container
    if (!context || !container) return
    const width = container.clientWidth
    const height = container.clientHeight
    if (width <= 0 || height <= 0) return
    context.app.renderer.resize(width, height)
    this.#scene?.resize(width, height)
  }

  #onVisibility = (): void => {
    const app = this.#context?.app
    if (!app || !this.#scene) return
    if (document.hidden) app.stop()
    else app.start()
  }

  #onContextLost = (event: Event): void => {
    event.preventDefault()
    this.release()
    this.#context?.app.destroy()
    this.#context = null
    this.#failed = true
  }

  #teardown(): void {
    const context = this.#context
    const scene = this.#scene
    if (!context) return
    const canvas = context.app.canvas
    this.#observer?.disconnect()
    this.#observer = null
    document.removeEventListener('visibilitychange', this.#onVisibility)
    canvas.removeEventListener('webglcontextlost', this.#onContextLost)
    context.app.ticker.remove(this.#tick)
    context.app.stop()
    context.app.stage.removeChildren()
    scene?.destroy()
    canvas.remove()
    this.#scene = null
    this.#container = null
  }
}

let sharedHost: PixiEffectsHost | null = null
let backgroundHost: PixiEffectsHost | null = null

export function getPixiEffectsHost(): PixiEffectsHost {
  sharedHost ??= new PixiEffectsHost()
  return sharedHost
}

// Ambient empty-session effects need their own persistent Application: the
// picker's overlay reuses/moves its canvas and must not tear the background down.
export function getPixiBackgroundHost(): PixiEffectsHost {
  backgroundHost ??= new PixiEffectsHost()
  return backgroundHost
}
