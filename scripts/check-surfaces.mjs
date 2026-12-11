#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = 'apps/desktop/src/renderer/src'
const scans = ['App.tsx', 'features', 'plugins']
const forbidden = [
  /\bbg-(canvas|surface|background|card|popover)\b/,
  /--app-(workspace|sidebar|panel|glass)-surface/,
  /--app-glass-border/,
  /--app-divider/,
  /--app-(surface-opacity|glass-blur|scrim-opacity)/
]

function files(path) {
  const full = join(root, path)
  const info = statSync(full)
  if (info.isFile()) return full.endsWith('.tsx') ? [full] : []
  return readdirSync(full).flatMap((entry) => {
    if (entry === 'node_modules' || entry.endsWith('.test.tsx') || entry.endsWith('.test.ts')) {
      return []
    }
    const child = join(full, entry)
    return statSync(child).isDirectory() ? files(relative(root, child)) : child.endsWith('.tsx') ? [child] : []
  })
}

const failures = []
for (const file of scans.flatMap(files)) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  for (const [index, line] of lines.entries()) {
    for (const pattern of forbidden) {
      if (pattern.test(line)) {
        failures.push(`${relative(root, file)}:${index + 1}: ${line.trim()}`)
        break
      }
    }
  }
}

if (failures.length) {
  console.error('surface check failed: use semantic surface roles')
  for (const failure of failures) console.error(`  ${failure}`)
  process.exit(1)
}
console.log('surface check: ok')
