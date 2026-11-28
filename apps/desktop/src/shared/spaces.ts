export const SPACE_HARNESSES = ['omp', 'pi'] as const

export type SpaceHarness = (typeof SPACE_HARNESSES)[number]

/** A local space binds a folder and a harness to the sessions started in it. */
export interface Space {
  id: string
  name: string
  folder: string
  harness: SpaceHarness
  /** ISO timestamp. */
  createdAt: string
  /** Last session the user opened from this space, if any. */
  lastSessionId: string | null
}

export interface CreateSpaceInput {
  name: string
  harness: SpaceHarness
  /**
   * Absolute folder approved through the system picker. When omitted the main
   * process opens the picker itself; renderer-provided paths are rejected
   * unless they came from that picker.
   */
  folder?: string
}

export interface UpdateSpaceInput {
  name?: string
  harness?: SpaceHarness
  lastSessionId?: string | null
}

/** Minimal shape needed to match a core session to a space. */
export interface SpaceSessionRef {
  id: string
  cwd: string
  harnessId: string
}

export interface SpacesApi {
  list: () => Promise<Space[]>
  /** Opens the OS folder picker in main and approves the chosen folder. */
  pickFolder: () => Promise<string | null>
  create: (input: CreateSpaceInput) => Promise<Space>
  update: (id: string, patch: UpdateSpaceInput) => Promise<Space>
  delete: (id: string) => Promise<Space[]>
  /** Re-reads the space and fails when its folder no longer exists. */
  select: (id: string) => Promise<Space>
}

export const SPACES_IPC = {
  list: 'spaces:list',
  pickFolder: 'spaces:pick-folder',
  create: 'spaces:create',
  update: 'spaces:update',
  delete: 'spaces:delete',
  select: 'spaces:select'
} as const

export function isSpaceHarness(value: unknown): value is SpaceHarness {
  return value === 'omp' || value === 'pi'
}

/**
 * Canonical path form for comparing a space folder with a session cwd.
 * Backslashes become forward slashes, duplicate and trailing separators are
 * dropped, and Windows-style paths are case-folded.
 */
export function normalizeSpaceFolder(folder: string): string {
  const slashed = folder.trim().replace(/\\/g, '/')
  const unc = slashed.startsWith('//')
  let path = (unc ? slashed.slice(2) : slashed).replace(/\/{2,}/g, '/')
  if (path.length > 1) path = path.replace(/\/+$/, '')
  const normalized = unc ? `//${path}` : path
  const windows = normalized.startsWith('//') || /^[a-zA-Z]:(\/|$)/.test(normalized)
  return windows ? normalized.toLowerCase() : normalized
}

/**
 * Sessions belong to a space only when both the folder and the harness match
 * exactly. There is no separate space protocol in core; folder + harness is
 * the entire binding.
 */
export function filterSessions<S extends SpaceSessionRef>(
  space: Pick<Space, 'folder' | 'harness'>,
  sessions: readonly S[]
): S[] {
  if (!space.folder.trim()) return []
  const folder = normalizeSpaceFolder(space.folder)
  return sessions.filter(
    (session) =>
      session.harnessId === space.harness &&
      Boolean(session.cwd.trim()) &&
      normalizeSpaceFolder(session.cwd) === folder
  )
}
