import type { PluginSource } from '../../shared/plugins'

function splitNpmSpec(value: string): { name: string; version?: string } {
  const at = value.lastIndexOf('@')
  if (at > 0) return { name: value.slice(0, at), version: value.slice(at + 1) }
  return { name: value }
}

export function parsePluginSource(input: string): PluginSource {
  const value = input.trim()
  if (!value) throw new Error('plugin source is empty')

  if (value.startsWith('npm:')) return { kind: 'npm', value: value.slice(4) }
  if (value.startsWith('github:')) return { kind: 'github', value: value.slice(7) }
  if (/^https?:\/\/(www\.)?npmjs\.com\/package\//i.test(value)) {
    const rest = decodeURIComponent(value.split('/package/')[1]!.split(/[?#]/)[0]!)
    const marker = rest.lastIndexOf('/v/')
    const spec = marker > 0 ? `${rest.slice(0, marker)}@${rest.slice(marker + 3)}` : rest
    return { kind: 'npm', value: spec }
  }
  if (/^https?:\/\/registry\.npmjs\.org\//i.test(value)) {
    return { kind: 'npm', value: decodeURIComponent(value.slice(value.indexOf('.org/') + 5)) }
  }
  if (/\.(tar\.gz|tgz)(?:[?#].*)?$/i.test(value)) return { kind: 'url', value }
  if (/^https?:\/\/(www\.)?github\.com\//i.test(value)) {
    const url = new URL(value)
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts.length >= 2) {
      const treeRef = parts[2] === 'tree' ? parts[3] : undefined
      const releaseRef = parts[2] === 'releases' && parts[3] === 'tag' ? parts[4] : undefined
      const ref = treeRef ?? releaseRef
      return { kind: 'github', value: `${parts[0]}/${parts[1]}${ref ? `#${ref}` : ''}` }
    }
  }
  throw new Error('Use npm:, github:, a GitHub repository URL, or a .tar.gz URL')
}

export async function resolveArchive(source: PluginSource): Promise<string> {
  if (source.kind === 'url') return source.value

  if (source.kind === 'npm') {
    const spec = splitNpmSpec(source.value)
    if (!spec.name) throw new Error('npm source is empty')
    const encoded = spec.name.startsWith('@')
      ? spec.name.replace('/', '%2f')
      : encodeURIComponent(spec.name)
    const response = await fetch(`https://registry.npmjs.org/${encoded}`)
    if (!response.ok) throw new Error(`npm lookup failed: ${response.status}`)
    const metadata = (await response.json()) as {
      'dist-tags'?: { latest?: string }
      versions?: Record<string, { dist?: { tarball?: string } }>
    }
    const version = spec.version ?? metadata['dist-tags']?.latest
    const tarball = version ? metadata.versions?.[version]?.dist?.tarball : undefined
    if (!tarball) throw new Error('npm package has no tarball')
    return tarball
  }

  if (source.kind === 'github') {
    const [repo, hash] = source.value.split('#')
    const parts = (repo ?? '').split('/')
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error('GitHub source must be owner/repo')
    }
    let ref = hash
    if (!ref) {
      const response = await fetch(`https://api.github.com/repos/${parts[0]}/${parts[1]}`)
      if (!response.ok) throw new Error(`GitHub lookup failed: ${response.status}`)
      const metadata = (await response.json()) as { default_branch?: string }
      ref = metadata.default_branch ?? 'main'
    }
    return `https://codeload.github.com/${parts[0]}/${parts[1]}/tar.gz/${encodeURIComponent(ref)}`
  }

  throw new Error('unsupported plugin source')
}
