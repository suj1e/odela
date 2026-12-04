# Plugins

odela plugins are local JavaScript modules that contribute tabs and other host
extensions. There is no signing, trust review, or permission system: installing
a plugin means running that plugin.

## Package

```text
plugin.json
main.js
style.css
assets/
```

`plugin.json`:

```json
{
  "id": "acme.hello",
  "name": "Hello Tab",
  "version": "1.0.0",
  "apiVersion": 1,
  "main": "main.js",
  "styles": ["style.css"]
}
```

`main.js` is an ESM module and must default-export a plugin definition:

```js
export default {
  manifest: {
    id: 'acme.hello',
    name: 'Hello Tab',
    version: '1.0.0',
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
            const text = document.createElement('pre')
            text.textContent = tab.document?.bytes
              ? new TextDecoder().decode(tab.document.bytes)
              : tab.input.type
            container.append(text)
            return { dispose: () => text.remove() }
          }
        }
      }
    })
  }
}
```

Dependencies must be bundled into the package. The app does not run
`npm install`, lifecycle scripts, or a build step during installation.

## Tab API

```ts
type TabInput =
  | { type: 'file'; path: string }
  | { type: 'plugin'; pluginId: string; payload?: unknown }
  | { type: 'command'; command: string; payload?: unknown }

interface TabContribution {
  id: string
  priority?: number
  policy?: 'single' | 'multi'
  match(input: TabInput): boolean
  load(): Promise<TabModule>
}

interface TabModule {
  mount(container: HTMLElement, context: TabContext): TabHandle | Promise<TabHandle>
}

interface TabContext {
  input: TabInput
  document?: FileDocument
  theme: 'light' | 'dark'
  locale: string
  onDirtyChange(dirty: boolean): void
  setTitle(title: string): void
  writeText(content: string): Promise<void>
  openFile(path: string): void
  openExternal(url: string): void
}
```

The host owns the tab bar, loading, errors, dirty confirmation, save shortcuts,
and the right dock. A plugin owns only its tab content.

Built-in tabs:

- Text
- Image
- PDF
- DOCX
- Fallback

Higher priorities win. The fallback tab has priority `-100`.

## Install

Plugin Center accepts:

```text
github:owner/repo
github:owner/repo#v1.2.0
https://github.com/owner/repo
https://github.com/owner/repo/releases/tag/v1.2.0
npm:@acme/odela-hello
https://www.npmjs.com/package/@acme/odela-hello
https://example.com/plugin.tar.gz
```

GitHub repository installs use the default branch (or an explicit ref) and
expect a built `plugin.json` in the repository. npm installs use the latest
published tarball. Only `.tar.gz`/`.tgz` archives are accepted.

Local folders are supported for development via **Load local plugin** and are
not copied into the installed plugin directory.

Installed plugins live under the app user-data directory and are served through
`odela-plugin://<id>/<path>`.
