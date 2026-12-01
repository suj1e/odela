import { _electron as electron } from 'playwright'
import path from 'node:path'
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'odela', 'odela.exe')
const app = await electron.launch({ executablePath: exe })
const page = await app.firstWindow()
page.on('pageerror', (err) => console.log('pageerror', err.message))
page.on('console', (msg) => { if (msg.type() === 'error') console.log('console', msg.text()) })
await page.waitForSelector('main', { timeout: 30000 }); await page.waitForTimeout(1600)
const empty = page.locator('button').filter({ hasText: /b6a6/ }).first()
if (await empty.count()) await empty.click()
await page.waitForTimeout(2200)
console.log(await page.evaluate(() => ({
  backdrop: Boolean(document.querySelector('.session-empty-backdrop')),
  canvas: document.querySelector('.session-empty-backdrop canvas')?.getBoundingClientRect().toJSON(),
  pixiCanvas: document.querySelector('.session-empty-backdrop canvas')?.getAttribute('aria-hidden'),
  empty: Boolean(document.querySelector('[data-slot="empty"]'))
})))
const canvas = page.locator('.session-empty-backdrop canvas')
if (await canvas.count()) {
  const box = await canvas.boundingBox()
  await page.screenshot({ path: '../../build/pixi-empty-before.png' })
  await page.mouse.click(box.x + box.width * 0.38, box.y + box.height * 0.48)
  await page.waitForTimeout(260)
  await page.screenshot({ path: '../../build/pixi-empty-ripple.png' })
}
await app.close()
