import { _electron as electron } from 'playwright'
import path from 'node:path'
import { createHash } from 'node:crypto'

const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'odela', 'odela.exe')
const app = await electron.launch({ executablePath: exe })
const page = await app.firstWindow()
await page.waitForSelector('main', { timeout: 30000 })
await page.waitForTimeout(1300)
await app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1440, 900); w.center() })
await page.waitForTimeout(400)
const session = page.locator('button').filter({ hasText: /b6a6/ }).first(); if (await session.count()) await session.click()
await page.waitForTimeout(900)
await page.mouse.move(10, 10)
await page.waitForTimeout(500)

const metrics = await page.evaluate(() => {
  const rect = (el) => el ? { x: Math.round(el.getBoundingClientRect().x), y: Math.round(el.getBoundingClientRect().y), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height), bottom: Math.round(el.getBoundingClientRect().bottom) } : null
  const root = document.querySelector('.chat-column')
  const backdrop = document.querySelector('.session-empty-backdrop')
  const canvas = backdrop?.querySelector('canvas')
  const composer = document.querySelector('.chat-rail.shrink-0')
  const input = document.querySelector('textarea')
  return { viewport: { w: innerWidth, h: innerHeight }, root: rect(root), backdrop: rect(backdrop), canvas: rect(canvas), composer: rect(composer), input: rect(input), backdropStyle: backdrop && { zIndex: getComputedStyle(backdrop).zIndex, mask: getComputedStyle(backdrop).maskImage } }
})
console.log('metrics', JSON.stringify(metrics, null, 2))

const hash = (buf) => createHash('sha256').update(buf).digest('hex')
const a = await page.screenshot({ path: '../../build/backdrop-idle-a.png' })
await page.waitForTimeout(1200)
const b = await page.screenshot({ path: '../../build/backdrop-idle-b.png' })
console.log('idle hashes', hash(a), hash(b), 'same', hash(a) === hash(b))

const root = metrics.root
if (root) {
  await page.mouse.click(root.x + root.w / 2, root.y + root.h * 0.35)
  await page.waitForTimeout(180)
  const c = await page.screenshot({ path: '../../build/backdrop-pulse.png' })
  console.log('pulse differs', hash(c) !== hash(b))
  await page.waitForTimeout(2600)
  const d = await page.screenshot({ path: '../../build/backdrop-settled-a.png' })
  await page.waitForTimeout(1200)
  const e = await page.screenshot({ path: '../../build/backdrop-settled-b.png' })
  console.log('settled hashes', hash(d), hash(e), 'same', hash(d) === hash(e))
}
await app.close()
