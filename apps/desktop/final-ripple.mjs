import { _electron as electron } from 'playwright'
import path from 'node:path'
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'odela', 'odela.exe')
const app = await electron.launch({ executablePath: exe })
const page = await app.firstWindow()
page.on('pageerror', (err) => console.log('pageerror', err.message))
await page.waitForSelector('main', { timeout: 30000 }); await page.waitForTimeout(1400)
const empty = page.locator('button').filter({ hasText: /b6a6/ }).first()
if (await empty.count()) await empty.click()
await page.waitForTimeout(1800)
const canvas = page.locator('.session-empty-backdrop canvas')
if (await canvas.count()) {
  const box = await canvas.boundingBox()
  await page.screenshot({ path: '../../build/ripple-soft-before.png' })
  await page.mouse.click(box.x + box.width * 0.38, box.y + box.height * 0.48)
  await page.waitForTimeout(240)
  await page.screenshot({ path: '../../build/ripple-soft-after.png' })
}
await app.close()
