import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// Keep the Unix socket path short enough for sun_path on macOS.
const homeBase = process.platform === 'win32' ? tmpdir() : '/tmp'
const home = await mkdtemp(join(homeBase, 'odela-e2e-'))
const desktop = resolve(import.meta.dirname, '..')
const cli = resolve(desktop, '..', '..', 'build', 'cli', process.platform === 'win32' ? 'odela.exe' : 'odela')
let code = 0

const app = await electron.launch({
  args: ['.'],
  cwd: desktop,
  env: { ...process.env, HOME: home }
})

try {
  const page = await app.firstWindow()
  await page.waitForSelector('main')
  await page.waitForTimeout(2000)

  let output = ''
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      output = execFileSync(cli, ['status', '--json'], {
        env: { ...process.env, HOME: home },
        encoding: 'utf8'
      })
      break
    } catch {
      await page.waitForTimeout(250)
    }
  }

  const status = JSON.parse(output)
  if (status.app?.running !== true) {
    throw new Error(`CLI status did not reach Electron: ${output}`)
  }
  console.log(`control e2e: ${status.app.version}, ${status.panes?.length ?? 0} panes`)
} catch (error) {
  console.error(error)
  code = 1
} finally {
  app.process().kill('SIGKILL')
  await rm(home, { recursive: true, force: true })
  setTimeout(() => process.exit(code), 200)
}
