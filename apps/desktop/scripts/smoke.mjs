import { _electron as electron } from 'playwright'

let exitCode = 0
const app = await electron.launch({
  args: ['.'],
  cwd: process.cwd()
})

try {
  const page = await app.firstWindow()
  await page.waitForSelector('main')
  await page.waitForTimeout(1200)

  for (let i = 0; i < 3; i += 1) {
    const start = page.getByRole('button', { name: '开始使用' })
    if (await start.count()) {
      await start.click()
      break
    }
    const next = page.getByRole('button', { name: '下一步' })
    if (await next.count()) await next.click()
    await page.waitForTimeout(100)
  }
  await page.waitForTimeout(400)

  const header = await page.locator('header').innerText()
  if (!header.trim()) throw new Error('empty header')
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
