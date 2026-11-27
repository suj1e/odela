import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SpacesStore } from './store'

let root: string
let file: string

const now = (): Date => new Date('2026-01-02T03:04:05.000Z')

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'odela-spaces-'))
  file = join(root, 'userData', 'spaces.json')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

async function makeFolder(name: string): Promise<string> {
  const folder = join(root, name)
  await mkdir(folder, { recursive: true })
  return folder
}

describe('SpacesStore', () => {
  it('creates and persists the space shape', async () => {
    const folder = await makeFolder('app')
    const store = new SpacesStore(file, { now })
    const created = await store.create({ name: '  App  ', harness: 'omp', folder })

    expect(created).toMatchObject({
      name: 'App',
      folder,
      harness: 'omp',
      createdAt: '2026-01-02T03:04:05.000Z',
      lastSessionId: null
    })
    expect(created.id).toBeTruthy()

    const reopened = await new SpacesStore(file).list()
    expect(reopened).toEqual([created])

    const raw = JSON.parse(await readFile(file, 'utf8')) as {
      version: number
      spaces: unknown[]
    }
    expect(raw.version).toBe(1)
    expect(raw.spaces).toEqual([created])
  })

  it('updates name, harness and lastSessionId', async () => {
    const folder = await makeFolder('app')
    const store = new SpacesStore(file, { now })
    const created = await store.create({ name: 'App', harness: 'omp', folder })

    const renamed = await store.update(created.id, {
      name: ' Renamed ',
      harness: 'pi',
      lastSessionId: 'session-1'
    })
    expect(renamed).toMatchObject({ name: 'Renamed', harness: 'pi', lastSessionId: 'session-1' })

    const cleared = await store.update(created.id, { lastSessionId: null })
    expect(cleared.lastSessionId).toBeNull()

    expect(await new SpacesStore(file).list()).toEqual([cleared])
  })

  it('rejects duplicate folder and harness bindings', async () => {
    const folder = await makeFolder('app')
    const store = new SpacesStore(file, { now })
    await store.create({ name: 'App', harness: 'omp', folder })

    await expect(
      store.create({ name: 'Other', harness: 'omp', folder: `${folder}/` })
    ).rejects.toThrow(/already exists/)
    await expect(store.create({ name: 'Pi app', harness: 'pi', folder })).resolves.toMatchObject({
      harness: 'pi'
    })
    await expect(store.update((await store.list())[1]?.id ?? '', { harness: 'omp' })).rejects.toThrow(
      /already exists/
    )
  })

  it('validates folders on create and select', async () => {
    const folder = await makeFolder('app')
    const store = new SpacesStore(file, { now })
    const created = await store.create({ name: 'App', harness: 'omp', folder })

    await expect(
      store.create({ name: 'Missing', harness: 'omp', folder: join(root, 'nope') })
    ).rejects.toThrow('space folder does not exist')
    await expect(
      store.create({ name: 'Relative', harness: 'omp', folder: 'relative/path' })
    ).rejects.toThrow('absolute path')
    await expect(store.select(created.id)).resolves.toMatchObject({ id: created.id })

    await rm(folder, { recursive: true, force: true })
    await expect(store.select(created.id)).rejects.toThrow('space folder does not exist')
  })

  it('rejects files, blank names and invalid harnesses', async () => {
    const folder = await makeFolder('app')
    const store = new SpacesStore(file, { now })
    const notAFolder = join(root, 'file.txt')
    await writeFile(notAFolder, 'x')

    await expect(store.create({ name: 'App', harness: 'omp', folder: notAFolder })).rejects.toThrow(
      'not a directory'
    )
    await expect(store.create({ name: '   ', harness: 'omp', folder })).rejects.toThrow(
      'space name is required'
    )
    await expect(
      store.create({ name: 'App', harness: 'claude' as never, folder })
    ).rejects.toThrow('omp or pi')
  })

  it('removes spaces and persists the removal', async () => {
    const folder = await makeFolder('app')
    const store = new SpacesStore(file, { now })
    const created = await store.create({ name: 'App', harness: 'omp', folder })

    expect(await store.remove(created.id)).toEqual([])
    expect(await new SpacesStore(file).list()).toEqual([])
    expect(await store.remove('missing-id')).toEqual([])
  })

  it('tolerates corrupt and invalid persisted entries', async () => {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, '{not json')
    expect(await new SpacesStore(file).list()).toEqual([])

    await writeFile(
      file,
      JSON.stringify({
        version: 1,
        spaces: [
          { id: 'bad' },
          {
            id: 'ok',
            name: 'Kept',
            folder: await makeFolder('kept'),
            harness: 'pi',
            createdAt: '2026-01-01T00:00:00.000Z',
            lastSessionId: 42
          }
        ]
      })
    )
    expect(await new SpacesStore(file).list()).toEqual([
      {
        id: 'ok',
        name: 'Kept',
        folder: join(root, 'kept'),
        harness: 'pi',
        createdAt: '2026-01-01T00:00:00.000Z',
        lastSessionId: null
      }
    ])
  })

  it('serializes concurrent writes', async () => {
    const first = await makeFolder('first')
    const second = await makeFolder('second')
    const store = new SpacesStore(file, { now })

    await Promise.all([
      store.create({ name: 'First', harness: 'omp', folder: first }),
      store.create({ name: 'Second', harness: 'pi', folder: second })
    ])

    expect((await new SpacesStore(file).list()).map((space) => space.name).sort()).toEqual([
      'First',
      'Second'
    ])
  })
})
