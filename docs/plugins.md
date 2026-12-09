# Plugins

odela plugins are local JavaScript modules that contribute tabs. There is no
signing, trust review, sandbox, or permission system. This is the same
**trusted-extension** model as Herdr mods/plugins and DSH: install only code you
trust; a sandbox is required only for a marketplace that accepts untrusted code.

## Trust model

An installed plugin's code runs in the renderer main world with the same
privileges as odela itself. It can:

- read and write workspace files through `window.odela.files`;
- start terminal sessions and drive the browser pane;
- send prompts and control sessions through `window.odela.core`;
- install or remove other plugins;
- inject global CSS through its `styles` entries.

Installing a plugin means running that plugin. Only install plugins whose source
and author you trust. Plugin Center keeps this warning visible; v1 does not
pretend to isolate third-party code.

## Package

```text
plugin.json
main.js
style.css
assets/
```

`plugin.json` is the authoritative manifest:

```json
{
  "id": "acme.hello",
  "name": "Hello Tab",
  "version": "1.0.0",
  "apiVersion": 1,
  "main": "main.js",
  "styles": ["style.css"],
  "minAppVersion": "0.1.33",
  "description": "Read .hello files in a tab",
  "category": "Developer tools",
  "icon": "icon.svg"
}
```

- `id` matches `^[a-z0-9][a-z0-9._-]*$`; `odela.builtin.*` is reserved.
- `apiVersion` must be `1`.
- `minAppVersion` is optional; a plugin that requires a newer odela is not
  installed or previewed, and an already-installed one loads disabled until the
  app is updated.
- `description` (160 chars), `category` (40 chars), and `icon` are optional
  catalog metadata. `icon` must point at a png, jpg, jpeg, svg, webp, or avif
  file inside the package and is served through `odela-plugin://`. Plugin Center
  falls back to a monogram and the plugin id when they are absent.
- `main` and every `styles` entry must be files inside the package.
- Unknown fields are rejected. The full contract is
  [`contracts/plugin/v1.schema.json`](../contracts/plugin/v1.schema.json).

`main.js` is an ESM module and must default-export a plugin definition. The
manifest in that export must repeat the same `id` and `apiVersion`; `name` and
`version` always come from `plugin.json`.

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
    }
  },
  deactivate() {
    // Optional: release timers/listeners registered outside disposables.
  }
}
```

Dependencies must be bundled into the package. The app does not run
`npm install`, lifecycle scripts, or a build step during installation.

Installed plugins live under the app user-data directory and are served through
`odela-plugin://<id>/<path>`.

## Tab API

```ts
type TabInput =
  | { type: 'file'; path: string }
  | { type: 'plugin'; contributionId: string; payload?: unknown }
  | { type: 'command'; command: string; payload?: unknown }

interface TabContribution {
  id: string // unique within the owning plugin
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

Contribution ids are scoped by plugin id. Two plugins may both contribute a tab
called `text` without pointing at each other's viewer. Duplicate ids inside one
plugin are ignored.

The host owns the tab bar, loading, errors, dirty confirmation, save shortcuts,
and the right dock. A plugin owns only its tab content.

`activate` must finish registering contributions before it resolves.
`deactivate` is optional and runs when a plugin is disabled, removed, or the
plugin list reloads; contribution disposables run automatically.

Built-in tabs:

- Text
- Image
- PDF
- DOCX
- Fallback

Higher priorities win. The fallback tab has priority `-100`. v1 has one
contribution point (`tab`); the kernel supports more, but no other point is
public yet.

## Install

Plugin Center accepts:

```text
github:owner/repo
github:owner/repo#v1.2.0
https://github.com/owner/repo
https://github.com/owner/repo/releases/tag/v1.2.0
npm:@acme/odela-hello
npm:@acme/odela-hello@1.2.3
https://www.npmjs.com/package/@acme/odela-hello
https://www.npmjs.com/package/@acme/odela-hello/v/1.2.3
https://example.com/plugin.tar.gz
```

GitHub repository installs use the default branch (or an explicit ref) and
expect a built `plugin.json` in the repository. npm installs use the latest
published tarball unless a version is pinned. Only `.tar.gz`/`.tgz` archives
are accepted.

Plugin Center previews a package before installing it: name, version, id,
`apiVersion`, `minAppVersion`, resolved source, and the archive SHA-256. Cancel
discards the staged download. The checksum is recorded for audit; it is not an
independent publisher signature. Pin a GitHub ref or npm version when you need
reproducible installs.

Limits: 64 MiB archive, 256 MiB expanded, 10,000 entries. Only regular files and
directories are extracted; symlinks, hard links, and device entries are
rejected.

Installing a new version keeps the enabled state and one previous managed
installation. **Update** re-resolves the stored source; **Roll back** restores
the previous version and keeps the replaced one available for roll-forward.
Local plugins have no Update action; load the folder again to refresh. A local
install that replaced a managed version can still roll back to it.

Local folders are supported for development via **Load local plugin** and are
not copied into the installed plugin directory. Toggling, reinstalling, or
loading a local folder again reloads the renderer host; the entry module is
re-imported with a cache-busting revision, so re-run **Load local plugin** after
editing `main.js`. If a local multi-file plugin still serves stale sibling
modules, restart odela. Load and activation failures appear in Plugin Center
next to the plugin.
