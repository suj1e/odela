import { app } from 'electron'
import { join } from 'node:path'
import { SpacesStore } from './store'

export { registerSpacesIpc } from './ipc'
export { SpacesStore }

/** Persists spaces next to the other local desktop state under userData. */
export function createSpacesStore(): SpacesStore {
  return new SpacesStore(join(app.getPath('userData'), 'spaces.json'))
}
