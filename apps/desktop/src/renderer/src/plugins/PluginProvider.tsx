import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { InstalledPlugin } from '@shared/plugins'
import { PluginHost } from './kernel'
import { BUILTIN_PLUGINS } from './builtins'
import type { PluginDefinition } from './api'

interface PluginHostState {
  host: PluginHost
  ready: boolean
}

const PluginHostContext = createContext<PluginHostState | null>(null)

function resetPluginStyles(): void {
  for (const node of document.querySelectorAll('link[data-odela-plugin-style]')) node.remove()
}

function initialHost(): PluginHost {
  const host = new PluginHost()
  for (const plugin of BUILTIN_PLUGINS) host.register(plugin)
  for (const plugin of BUILTIN_PLUGINS) void host.activate(plugin.manifest.id)
  return host
}

async function buildHost(): Promise<PluginHost> {
  resetPluginStyles()
  const host = new PluginHost()
  for (const plugin of BUILTIN_PLUGINS) host.register(plugin)
  for (const plugin of BUILTIN_PLUGINS) await host.activate(plugin.manifest.id)

  let installed: InstalledPlugin[] = []
  try {
    installed = await window.odela.plugins.list()
  } catch (error) {
    console.error('[plugins] list failed', error)
  }

  for (const plugin of installed) {
    if (!plugin.enabled) continue
    for (const style of plugin.styleUrls) {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = style
      link.dataset.odelaPluginStyle = 'true'
      document.head.append(link)
    }
    try {
      const module = await import(/* @vite-ignore */ plugin.mainUrl)
      const definition = module.default as PluginDefinition | undefined
      if (!definition?.manifest || !definition.activate) continue
      host.register(definition)
      await host.activate(definition.manifest.id)
    } catch (error) {
      console.error(
        `[plugins] load failed: ${plugin.manifest.id}`,
        error instanceof Error ? error.stack ?? error.message : String(error)
      )
    }
  }
  return host
}

export function PluginProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [state, setState] = useState<PluginHostState>(() => ({
    host: initialHost(),
    ready: false
  }))

  useEffect(() => {
    let cancelled = false
    let generation = 0

    async function reload(): Promise<void> {
      const current = ++generation
      const host = await buildHost()
      if (!cancelled && current === generation) setState({ host, ready: true })
    }

    void reload()
    const dispose = window.odela.plugins.onChanged(() => {
      void reload()
    })
    return () => {
      cancelled = true
      dispose()
    }
  }, [])

  return <PluginHostContext.Provider value={state}>{children}</PluginHostContext.Provider>
}

export function usePluginHost(): PluginHostState {
  const value = useContext(PluginHostContext)
  if (!value) throw new Error('PluginProvider is missing')
  return value
}
