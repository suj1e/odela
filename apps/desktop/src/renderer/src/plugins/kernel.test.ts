import { describe, expect, it, vi } from 'vitest'
import { PluginHost } from './kernel'
import { tabPoint, type PluginDefinition, type TabContribution } from './api'

const tab: TabContribution = {
  id: 'demo',
  match: (input) => input.type === 'plugin' && input.contributionId === 'demo',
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
  it('registers tab contributions scoped by plugin and disposes them', async () => {
    const host = new PluginHost()
    host.register(plugin)
    await host.activate(plugin.manifest.id)
    expect(host.contributions(tabPoint)).toEqual([{ pluginId: 'test.demo', value: tab }])
    await host.deactivate(plugin.manifest.id)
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

  it('keeps the same contribution id from different plugins distinct', async () => {
    const host = new PluginHost()
    const second: PluginDefinition = {
      ...plugin,
      manifest: { ...plugin.manifest, id: 'test.other' }
    }
    host.register(plugin)
    host.register(second)
    await host.activate(plugin.manifest.id)
    await host.activate(second.manifest.id)
    expect(host.contributions(tabPoint).map((entry) => entry.pluginId)).toEqual([
      'test.demo',
      'test.other'
    ])
  })

  it('rolls back a failed activation and allows a retry', async () => {
    const host = new PluginHost()
    let attempts = 0
    host.register({
      ...plugin,
      async activate(context) {
        attempts += 1
        context.registerTab(tab)
        if (attempts === 1) throw new Error('activation exploded')
      }
    })
    await expect(host.activate(plugin.manifest.id)).rejects.toThrow('activation exploded')
    expect(host.contributions(tabPoint)).toEqual([])
    await host.activate(plugin.manifest.id)
    expect(attempts).toBe(2)
    expect(host.contributions(tabPoint)).toHaveLength(1)
  })

  it('runs the deactivate hook before dropping contributions', async () => {
    const host = new PluginHost()
    let deactivations = 0
    host.register({
      ...plugin,
      deactivate() {
        deactivations += 1
      }
    })
    await host.activate(plugin.manifest.id)
    await host.deactivate(plugin.manifest.id)
    expect(deactivations).toBe(1)
    expect(host.contributions(tabPoint)).toEqual([])
  })

  it('ignores duplicate ids registered by the same plugin', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const host = new PluginHost()
    host.register({
      ...plugin,
      activate(context) {
        context.registerTab(tab)
        context.registerTab(tab)
      }
    })
    await host.activate(plugin.manifest.id)
    expect(host.contributions(tabPoint)).toHaveLength(1)
    error.mockRestore()
  })
})
