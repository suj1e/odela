import { _electron as electron } from 'playwright'
import path from 'node:path'
const exe = path.join(process.env.LOCALAPPDATA, 'Programs', 'odela', 'odela.exe')
const app = await electron.launch({ executablePath: exe })
const page = await app.firstWindow()
await page.waitForSelector('main', { timeout: 30000 }); await page.waitForTimeout(1300)
const empty = page.locator('button').filter({ hasText: /b6a6/ }).first(); if (await empty.count()) await empty.click()
await page.waitForTimeout(1400)
const c=await page.locator('.session-empty-backdrop canvas').boundingBox()
await page.screenshot({path:'../../build/edge-before.png'})
await page.mouse.click(c.x+c.width*.18,c.y+c.height*.30)
await page.waitForTimeout(220)
await page.screenshot({path:'../../build/edge-after.png'})
await app.close()
