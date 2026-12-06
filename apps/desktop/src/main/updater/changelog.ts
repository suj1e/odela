import { readFileSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import type { ChangelogEntry } from '../../shared/updater'

/** Keep settings scannable; older releases are not useful in a dialog. */
export const CHANGELOG_LIMIT = 12

const SECTION_HEADING = /^##\s+\[([^\]]+)\](?:\([^)]*\))?\s*[-–—]\s*(\d{4}-\d{2}-\d{2})\s*$/
const BULLET = /^[-*]\s+(.+?)\s*$/

/**
 * Parse the repository CHANGELOG.md shape (`## [x.y.z] - yyyy-mm-dd` followed by
 * `- note` bullets). Malformed headings and sections without notes are dropped;
 * the newest `limit` entries are returned in file order.
 */
export function parseChangelog(markdown: string, limit = CHANGELOG_LIMIT): ChangelogEntry[] {
  const entries: ChangelogEntry[] = []
  let current: ChangelogEntry | null = null

  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trimEnd()
    // Any level-2 heading starts a new section, valid or not.
    if (/^##(?!#)/.test(line)) {
      if (current && current.notes.length > 0) entries.push(current)
      current = null
      const match = SECTION_HEADING.exec(line)
      if (match) {
        current = {
          version: match[1].trim().replace(/^v/, ''),
          date: match[2],
          notes: []
        }
      }
      continue
    }
    if (!current) continue
    const bullet = BULLET.exec(line)
    if (bullet) current.notes.push(bullet[1])
  }
  if (current && current.notes.length > 0) entries.push(current)

  return entries.slice(0, limit)
}

/**
 * Candidate CHANGELOG.md locations. Packaged builds ship the file via
 * electron-builder extraResources; dev builds read it from the repo root.
 */
function changelogCandidates(): string[] {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'CHANGELOG.md')]
    : [
        path.join(app.getAppPath(), '..', '..', 'CHANGELOG.md'),
        path.join(app.getAppPath(), '..', 'CHANGELOG.md')
      ]
  candidates.push(path.join(process.cwd(), '..', '..', 'CHANGELOG.md'))
  candidates.push(path.join(process.cwd(), 'CHANGELOG.md'))
  return [...new Set(candidates)]
}

/**
 * Read and parse the bundled changelog. Never throws: a missing or unreadable
 * file simply yields an empty history in the renderer.
 */
export function loadChangelog(): ChangelogEntry[] {
  try {
    for (const file of changelogCandidates()) {
      try {
        const entries = parseChangelog(readFileSync(file, 'utf8'))
        if (entries.length > 0) return entries
      } catch {
        // try the next candidate
      }
    }
  } catch {
    // fall through to the empty result
  }
  return []
}
