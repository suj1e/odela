import { execFile } from 'node:child_process'
import { devNull } from 'node:os'
import type { GitDiff, GitDiffRequest, GitStatus } from '../../shared/files'
import { emptyGitStatus, gitStatusFromError, parseGitStatus } from './git-parse'

const MAX_GIT_OUTPUT = 64 * 1024 * 1024
const MAX_DIFF_CHARS = 1_500_000
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
// os.devNull is `\\.\nul` on Windows; git --no-index only accepts NUL.
const NULL_DEVICE = process.platform === 'win32' ? 'NUL' : devNull

interface GitResult {
  code: number
  stdout: string
  stderr: string
}

export async function readGitStatus(root: string): Promise<GitStatus> {
  const prefix = await runGit(root, ['rev-parse', '--show-prefix'])
  if (prefix.code !== 0) {
    if (gitStatusFromError(prefix.stderr)) return emptyGitStatus()
    throw gitError('git rev-parse', prefix)
  }

  const result = await runGit(root, [
    '-c',
    'core.quotepath=false',
    'status',
    '--porcelain=v2',
    '--branch',
    '-z',
    '--untracked-files=all',
    '--',
    '.'
  ])
  if (result.code !== 0) {
    if (gitStatusFromError(result.stderr)) return emptyGitStatus()
    throw gitError('git status', result)
  }
  return parseGitStatus(result.stdout, prefix.stdout.trim())
}

export async function readGitDiff(root: string, request: GitDiffRequest = {}): Promise<GitDiff> {
  const path = request.path?.replace(/\\/g, '/').replace(/^\.\//, '') ?? null
  const untracked = request.untracked === true && path !== null

  if (untracked) {
    const result = await runGit(root, [
      '-c',
      'core.quotepath=false',
      'diff',
      '--no-index',
      '--no-color',
      '--no-ext-diff',
      '--no-textconv',
      '--',
      NULL_DEVICE,
      path
    ])
    // `--no-index` exits with 1 when the files differ.
    if (result.code !== 0 && result.code !== 1) throw gitError('git diff', result)
    return withLimit(path, false, result.stdout, true)
  }

  const head = await runGit(root, ['rev-parse', '--verify', '--quiet', 'HEAD'])
  const base = head.code === 0 ? 'HEAD' : EMPTY_TREE
  const args = [
    '-c',
    'core.quotepath=false',
    'diff',
    '--no-color',
    '--no-ext-diff',
    '--no-textconv'
  ]
  if (request.staged) args.push('--cached')
  args.push(base, '--', path ? `:(literal)${path}` : '.')

  const result = await runGit(root, args)
  if (result.code !== 0) throw gitError('git diff', result)
  return withLimit(path, request.staged === true, result.stdout, false)
}

function withLimit(path: string | null, staged: boolean, text: string, untracked: boolean): GitDiff {
  if (text.length <= MAX_DIFF_CHARS) {
    return { path, staged, text, truncated: false, untracked }
  }
  return { path, staged, text: text.slice(0, MAX_DIFF_CHARS), truncated: true, untracked }
}

function gitError(command: string, result: GitResult): Error {
  const detail = result.stderr.trim().split('\n')[0]?.slice(0, 500)
  return new Error(detail ? `${command} failed: ${detail}` : `${command} failed`)
}

function runGit(cwd: string, args: string[]): Promise<GitResult> {
  const { promise, resolve } = Promise.withResolvers<GitResult>()
  execFile(
    'git',
    args,
    {
      cwd,
      encoding: 'utf8',
      maxBuffer: MAX_GIT_OUTPUT,
      timeout: 20_000,
      windowsHide: true,
      env: {
        ...process.env,
        GIT_OPTIONAL_LOCKS: '0',
        GIT_TERMINAL_PROMPT: '0',
        GIT_PAGER: 'cat',
        LC_ALL: 'C',
        LANGUAGE: 'C'
      }
    },
    (error, stdout, stderr) => {
      if (!error) {
        resolve({ code: 0, stdout: stdout ?? '', stderr: stderr ?? '' })
        return
      }
      resolve({
        code: typeof error.code === 'number' ? error.code : 1,
        stdout: stdout ?? '',
        stderr: stderr ?? error.message
      })
    }
  )
  return promise
}
