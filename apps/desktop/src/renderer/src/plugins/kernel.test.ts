import { describe, expect, it } from 'vitest'
import { PluginHost } from './kernel'
import { tabPoint, type PluginDefinition, type TabContribution } from './api'

const tab: TabContribution = {
  id: 'demo',
  match: (input) => input.type === 'plugin' && input.pluginId === 'demo',
  load: async () => ({ mount: () => ({ dispose: () => undefined }) })
}

const plugin: PluginDefinition = {
  manifest: {
    id: 'test.demo',
    name: 'Demo',
    version: '1.0.0',
    apiVersion: 1,
    main: 'main.js'
  },
  activate(context) {
    context.registerTab(tab)
  }
}

describe('plugin host', () => {
  it('registers typed tab contributions and disposes them', async () => {
    const host = new PluginHost()
    host.register(plugin)
    await host.activate(plugin.manifest.id)
    expect(host.contributions(tabPoint)).toEqual([tab])
    host.deactivate(plugin.manifest.id)
    expect(host.contributions(tabPoint)).toEqual([])
  })

  it('does not activate the same plugin twice', async () => {
    const host = new PluginHost()
    let activations = 0
    host.register({
      ...plugin,
      async activate(context) {
        activations += 1
        context.registerTab(tab)
      }
    })
    await host.activate(plugin.manifest.id)
    await host.activate(plugin.manifest.id)
    expect(activations).toBe(1)
  })
})
