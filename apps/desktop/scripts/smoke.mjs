import { _electron as electron } from 'playwright'

let exitCode = 0
const app = await electron.launch({
  args: ['.'],
  cwd: process.cwd()
})

try {
  const page = await app.firstWindow()
  await page.waitForSelector('main')
  await page.waitForTimeout(1500)

  const header = await page.locator('header').innerText()
  if (!header.includes('core:')) throw new Error(`unexpected header: ${header}`)
  console.log(header.replaceAll('\n', ' | '))

  await page.screenshot({ path: '/tmp/odela-electron-smoke.png' })
  console.log('screenshot: /tmp/odela-electron-smoke.png')
} catch (error) {
  console.error(error)
  exitCode = 1
} finally {
  app.process().kill('SIGKILL')
  setTimeout(() => process.exit(exitCode), 200)
}
