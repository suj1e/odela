# desktop

Electron desktop client for odela.

- Runtime: Electron 45
- Build: electron-vite 6 + Vite 8
- UI: React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui (Radix) + Motion
- Package manager: pnpm 11
- Core: main process connects to the local `odela-core` daemon; renderer never sees the token
- Browser pane: native `WebContentsView`
- Terminal: utility process + `node-pty`

## Commands

```bash
pnpm install
pnpm dev
pnpm typecheck
pnpm build
pnpm package
```

## Boundaries

- `src/main`: window, core client, control server, browser host, files, updater.
- `src/preload`: thin `contextBridge` surface only.
- `src/renderer`: React UI; no Node or Electron APIs.
- `src/shared`: generated protocol types and shared IPC types.
- `src/utility`: terminal and other isolated Node processes.
