export default {
  manifest: {
    id: 'acme.hello',
    name: 'Hello Tab',
    version: '0.1.0',
    apiVersion: 1,
    main: 'main.js'
  },
  activate(context) {
    context.registerTab({
      id: 'hello',
      policy: 'multi',
      match(input) {
        return input.type === 'file' && input.path.endsWith('.hello')
      },
      async load() {
        return {
          mount(container, tab) {
            const frame = document.createElement('div')
            frame.style.padding = '24px'
            const text = document.createElement('pre')
            text.textContent = tab.document?.bytes
              ? new TextDecoder().decode(tab.document.bytes)
              : 'Hello from an odela plugin'
            frame.append(text)
            container.append(frame)
            return { dispose: () => frame.remove() }
          }
        }
      }
    })
  }
}
