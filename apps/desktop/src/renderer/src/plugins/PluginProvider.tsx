import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { InstalledPlugin } from '@shared/plugins'
import { PluginHost } from './kernel'
import { BUILTIN_PLUGINS } from './builtins'
import type { PluginDefinition } from './api'

interface PluginHostState {
  host: PluginHost
  ready: boolean
  errors: Record<string, string>
  listError: string | null
}

interface BuildResult {
  host: PluginHost
  errors: Record<string, string>
  listError: string | null
  styles: string[]
}

const PluginHostContext = createContext<PluginHostState | null>(null)

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function setPluginStyles(urls: string[]): void {
  for (const node of document.querySelectorAll('link[data-odela-plugin-style]')) node.remove()
  for (const href of urls) {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    link.dataset.odelaPluginStyle = 'true'
    document.head.append(link)
  }
}

function withRevision(url: string, revision: number): string {
  return `${url}${url.includes('?') ? '&' : '?'}v=${revision}`
}

interface LoadedDefinition {
  activate: PluginDefinition['activate']
  deactivate?: PluginDefinition['deactivate']
  manifest: { id: string; apiVersion: number }
}

function isLoadedDefinition(value: unknown): value is LoadedDefinition {
  if (typeof value !== 'object' || value === null) return false
  if (!('activate' in value) || typeof value.activate !== 'function') return false
  if (!('manifest' in value) || typeof value.manifest !== 'object' || value.manifest === null) {
    return false
  }
  const manifest = value.manifest
  if (!('id' in manifest) || typeof manifest.id !== 'string') return false
  if (!('apiVersion' in manifest) || typeof manifest.apiVersion !== 'number') return false
  if (
    'deactivate' in value &&
    value.deactivate !== undefined &&
    typeof value.deactivate !== 'function'
  ) {
    return false
  }
  return true
}

function definitionFromModule(plugin: InstalledPlugin, module: unknown): PluginDefinition {
  if (typeof module !== 'object' || module === null || !('default' in module)) {
    throw new Error('plugin module has no default export')
  }
  const definition = module.default
  if (!isLoadedDefinition(definition)) {
    throw new Error('plugin default export is invalid')
  }
  if (definition.manifest.id !== plugin.manifest.id) {
    throw new Error('plugin manifest id does not match plugin.json')
  }
  if (definition.manifest.apiVersion !== plugin.manifest.apiVersion) {
    throw new Error('plugin manifest apiVersion does not match plugin.json')
  }
  return {
    manifest: plugin.manifest,
    activate: definition.activate,
    ...(definition.deactivate ? { deactivate: definition.deactivate } : {})
  }
}

function initialHost(): PluginHost {
  const host = new PluginHost()
  for (const plugin of BUILTIN_PLUGINS) host.register(plugin)
  for (const plugin of BUILTIN_PLUGINS) {
    void host.activate(plugin.manifest.id).catch((error) => {
      console.error(`[plugins] builtin activation failed: ${plugin.manifest.id}`, error)
    })
  }
  return host
}

async function buildHost(revision: number): Promise<BuildResult> {
  const host = new PluginHost()
  const errors: Record<string, string> = {}
  for (const plugin of BUILTIN_PLUGINS) host.register(plugin)
  for (const plugin of BUILTIN_PLUGINS) {
    try {
      await host.activate(plugin.manifest.id)
    } catch (error) {
      errors[plugin.manifest.id] = message(error)
    }
  }

  let installed: InstalledPlugin[] = []
  let listError: string | null = null
  try {
    installed = await window.odela.plugins.list()
  } catch (error) {
    listError = message(error)
  }

  const styles: string[] = []
  for (const plugin of installed) {
    if (!plugin.enabled) continue
    styles.push(...plugin.styleUrls.map((url) => withRevision(url, revision)))
    try {
      // Plugin entry points come from installed manifests, so the specifier is runtime-selected.
      const module = await import(/* @vite-ignore */ withRevision(plugin.mainUrl, revision))
      const definition = definitionFromModule(plugin, module)
      if (!host.register(definition)) throw new Error('plugin id is already registered')
      await host.activate(definition.manifest.id)
    } catch (error) {
      errors[plugin.manifest.id] = message(error)
    }
  }

  return { host, errors, listError, styles }
}

export function PluginProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [state, setState] = useState<PluginHostState>(() => ({
    host: initialHost(),
    ready: false,
    errors: {},
    listError: null
  }))
  const hostRef = useRef(state.host)

  useEffect(() => {
    let cancelled = false
    let generation = 0

    async function reload(): Promise<void> {
      const current = ++generation
      try {
        const next = await buildHost(Date.now())
        if (cancelled || current !== generation) {
          await next.host.dispose()
          return
        }
        const previous = hostRef.current
        hostRef.current = next.host
        setPluginStyles(next.styles)
        setState({
          host: next.host,
          ready: true,
          errors: next.errors,
          listError: next.listError
        })
        if (previous) queueMicrotask(() => void previous.dispose())
      } catch (error) {
        if (cancelled || current !== generation) return
        setState((value) => ({ ...value, ready: true, listError: message(error) }))
      }
    }

    void reload()
    const dispose = window.odela.plugins.onChanged(() => {
      void reload()
    })
    return () => {
      cancelled = true
      dispose()
      const host = hostRef.current
      queueMicrotask(() => void host.dispose())
    }
  }, [])

  return <PluginHostContext.Provider value={state}>{children}</PluginHostContext.Provider>
}

export function usePluginHost(): PluginHostState {
  const value = useContext(PluginHostContext)
  if (!value) throw new Error('PluginProvider is missing')
  return value
}
