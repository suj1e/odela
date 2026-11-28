import type { GitChangeKind, GitFileStatus, GitStatus } from '../../shared/files'

const STATUS_FIELDS = 8
const RENAME_FIELDS = 9
const UNMERGED_FIELDS = 10

export function emptyGitStatus(): GitStatus {
  return {
    isRepo: false,
    branch: null,
    detached: false,
    initial: false,
    ahead: 0,
    behind: 0,
    files: []
  }
}

/**
 * Parse `git status --porcelain=v2 --branch -z` output.
 *
 * `prefix` is the output of `git rev-parse --show-prefix`, used to translate
 * repository-root-relative paths (which porcelain v2 always reports) into
 * workspace-root-relative paths. Records outside the prefix are discarded.
 */
export function parseGitStatus(raw: string, prefix = ''): GitStatus {
  const status: GitStatus = {
    isRepo: true,
    branch: null,
    detached: false,
    initial: false,
    ahead: 0,
    behind: 0,
    files: []
  }

  const fields = raw.split('\0')
  for (let index = 0; index < fields.length; index += 1) {
    const record = fields[index]
    if (!record) continue

    if (record.startsWith('# ')) {
      applyHeader(record.slice(2), status)
      continue
    }
    if (record.startsWith('? ')) {
      const path = stripPrefix(record.slice(2), prefix)
      if (path) status.files.push(fileStatus(path, '.', '?', { untracked: true }))
      continue
    }
    if (record.startsWith('! ')) continue

    if (record.startsWith('1 ')) {
      const parts = splitFields(record.slice(2), STATUS_FIELDS)
      if (!parts) continue
      const path = stripPrefix(parts[7], prefix)
      if (path) status.files.push(fileStatus(path, parts[0][0], parts[0][1]))
      continue
    }

    if (record.startsWith('2 ')) {
      const parts = splitFields(record.slice(2), RENAME_FIELDS)
      // With -z the original path is the next NUL-terminated field.
      const origField = fields[index + 1]
      if (parts) {
        index += 1
        const path = stripPrefix(parts[8], prefix)
        const origPath = origField ? stripPrefix(origField, prefix) : null
        if (path) {
          status.files.push(
            fileStatus(path, parts[0][0], parts[0][1], {
              origPath: origPath ?? undefined
            })
          )
        }
      } else if (origField !== undefined) {
        index += 1
      }
      continue
    }

    if (record.startsWith('u ')) {
      const parts = splitFields(record.slice(2), UNMERGED_FIELDS)
      if (!parts) continue
      const path = stripPrefix(parts[9], prefix)
      if (path) {
        status.files.push(fileStatus(path, parts[0][0], parts[0][1], { conflicted: true }))
      }
    }
  }

  status.files.sort((left, right) => left.path.localeCompare(right.path))
  return status
}

export function gitStatusFromError(stderr: string): boolean {
  return /not a git repository/i.test(stderr)
}

function applyHeader(line: string, status: GitStatus): void {
  const space = line.indexOf(' ')
  if (space < 0) return
  const key = line.slice(0, space)
  const value = line.slice(space + 1)

  if (key === 'branch.oid' && value === '(initial)') {
    status.initial = true
  } else if (key === 'branch.head') {
    if (value === '(detached)') status.detached = true
    else status.branch = value
  } else if (key === 'branch.ab') {
    const match = /^\+(\d+) -(\d+)$/.exec(value)
    if (match) {
      status.ahead = Number(match[1])
      status.behind = Number(match[2])
    }
  }
}

function fileStatus(
  path: string,
  index: string,
  worktree: string,
  options: { origPath?: string; untracked?: boolean; conflicted?: boolean } = {}
): GitFileStatus {
  const indexLetter = normalizeLetter(index)
  const worktreeLetter = normalizeLetter(worktree)
  const untracked = options.untracked === true
  const conflicted = options.conflicted === true || isConflict(indexLetter, worktreeLetter)

  return {
    path,
    ...(options.origPath ? { origPath: options.origPath } : {}),
    index: indexLetter,
    worktree: worktreeLetter,
    kind: conflicted ? 'conflicted' : kindFor(indexLetter, worktreeLetter, untracked),
    staged: !untracked && !conflicted && indexLetter !== '.',
    unstaged: !conflicted && (untracked || worktreeLetter !== '.'),
    untracked
  }
}

function kindFor(index: string, worktree: string, untracked: boolean): GitChangeKind {
  if (untracked) return 'untracked'
  const letters = `${index}${worktree}`
  if (letters.includes('R')) return 'renamed'
  if (letters.includes('C')) return 'copied'
  if (letters.includes('D')) return 'deleted'
  if (letters.includes('A')) return 'added'
  if (letters.includes('T')) return 'type-changed'
  return 'modified'
}

function isConflict(index: string, worktree: string): boolean {
  if (index === 'U' || worktree === 'U') return true
  return (index === 'A' && worktree === 'A') || (index === 'D' && worktree === 'D')
}

function normalizeLetter(letter: string): string {
  return !letter || letter === ' ' ? '.' : letter.slice(0, 1)
}

/** Split off `count` space-separated fields, keeping spaces inside the last one. */
function splitFields(record: string, count: number): string[] | null {
  const fields: string[] = []
  let rest = record
  for (let index = 0; index < count - 1; index += 1) {
    const space = rest.indexOf(' ')
    if (space <= 0) return null
    fields.push(rest.slice(0, space))
    rest = rest.slice(space + 1)
  }
  if (!rest) return null
  fields.push(rest)
  return fields
}

function stripPrefix(path: string, prefix: string): string | null {
  if (!prefix) return path
  if (path === prefix.replace(/\/$/, '')) return '.'
  if (!path.startsWith(prefix)) return null
  return path.slice(prefix.length)
}
