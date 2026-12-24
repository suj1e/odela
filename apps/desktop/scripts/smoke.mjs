// smoke：隐藏窗口 Electron + 临时 M2 smoke daemon；CDP 截图/焦点/关键交互与控制台错误检查。
// 用法：node apps/desktop/scripts/smoke.mjs
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, rm } from 'node:fs/promises'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Cdp, focusAudit, sleep, waitForTarget } from './smoke-cdp.mjs'
import { startSmokeDaemon } from './smoke-daemon.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const outDir = join(root, 'out', 'smoke')
const port = 9300 + (process.pid % 500)
const pkgVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version

function build() {
  const result = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['build'], {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    windowsHide: true,
  })
  if (result.status !== 0) throw new Error('electron-vite build failed')
}




async function main() {
  build()
  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })
  const profile = mkdtempSync(join(tmpdir(), 'odela-smoke-profile-'))
  const daemon = await startSmokeDaemon()
  const electronPath = require('electron')
  console.log('smoke: 启动隐藏窗口 Electron（--hidden / ODELA_SMOKE_HIDDEN=1）')
  const child = spawn(
    electronPath,
    [`--remote-debugging-port=${port}`, `--user-data-dir=${join(profile, 'userdata')}`, '.', '--hidden'],
    {
    cwd: root,
    env: {
      ...process.env,
      ODELA_SOCKET: daemon.endpoint,
      ODELA_SMOKE_HIDDEN: '1',
      HERDR_APP_HOME: join(profile, 'herdr-app'),
    },
    stdio: 'ignore',
    windowsHide: true,
  })
  let killed = false
  const killTree = () => {
    if (killed) return
    killed = true
    try { child.kill() } catch {}
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    }
  }
  const terminateElectron = async () => {
    if (child.exitCode !== null || child.signalCode !== null) {
      killTree()
      await sleep(150)
      return
    }
    const exited = new Promise((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        resolve()
      }
      child.once('exit', finish)
      setTimeout(finish, 3000)
    })
    killTree()
    await exited
    await sleep(200)
  }
  process.once('exit', killTree)
  process.once('SIGINT', () => { killTree(); process.exit(130) })
  process.once('SIGTERM', () => { killTree(); process.exit(143) })
  let cdp
  try {
    const wsUrl = await waitForTarget(port)
    cdp = new Cdp(wsUrl)
    await cdp.open()
    await cdp.send('Runtime.enable')
    await cdp.send('Page.enable')
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined)
    await cdp.waitFor(
      `document.querySelector('[data-bot-id="odela"]') && document.querySelector('[data-slot="sidebar"]')`,
      'odela bot loaded',
    )
    await sleep(500)
    await cdp.waitFor(
      `document.querySelector('img[src^="odela-attachment://"]')?.complete && document.querySelector('img[src^="odela-attachment://"]')?.naturalWidth > 0`,
      'custom protocol image loaded',
    )
    const avatar = await cdp.evaluate(`(() => {
      const el = document.querySelector('[data-slot="sidebar-menu-button"] [data-blob-avatar]')
      if (!el) return null
      return { span: el.getBoundingClientRect().width, svg: el.querySelector('svg')?.getBoundingClientRect().width ?? 0 }
    })()`)
    if (!avatar || avatar.svg < 32) throw new Error(`sidebar avatar too small: ${JSON.stringify(avatar)}`)
    console.log(`smoke: 侧栏头像 ${avatar.svg.toFixed(1)}px (span ${avatar.span}px)`)
    await cdp.evaluate(`window.dispatchEvent(new Event('focus'))`)
    const deadline = Date.now() + 3000
    while (daemon.getAudit().markRead < 1 && Date.now() < deadline) await sleep(100)
    if (daemon.getAudit().markRead < 1) throw new Error('auto markRead was not called')
    await cdp.screenshot(join(outDir, '01-odela-question.png'))
    await focusAudit(cdp)

    // 搜索 + 消息定位
    await cdp.evaluate(`document.querySelector('input[aria-label="搜索 Bot"]')?.focus()`)
    await cdp.setInput('input[aria-label="搜索 Bot"]', '发布')
    await cdp.waitFor(`document.querySelectorAll('[data-slot="command-item"]').length > 0`, 'search results')
    await sleep(300)
    await cdp.screenshot(join(outDir, '02-search-results.png'))
    await cdp.press('ArrowDown', 'ArrowDown', 40)
    await cdp.press('Enter', 'Enter', 13)
    await cdp.waitFor(`document.querySelector('.search-hit-highlight')`, 'message jump highlight')
    await sleep(250)
    await cdp.screenshot(join(outDir, '03-search-jump.png'))
    if (daemon.getAudit().search < 1 || daemon.getAudit().context < 1) throw new Error('search/context not called')

    // 新建 Bot（头像图案/换一个）
    await cdp.click(`document.querySelector('button[aria-label="新建 Bot"]')`, '新建 Bot')
    await cdp.waitFor(`document.querySelector('[data-slot="dialog-content"]')`, 'new bot dialog')
    await cdp.waitFor(`document.querySelector('#new-bot-name')?.value.length > 0`, 'suggested bot name')
    const before = await cdp.evaluate(`document.querySelector('#new-bot-name')?.value`)
    await cdp.waitFor(`document.querySelectorAll('[aria-label^="选择头像图案"]').length === 5`, 'avatar pattern options')
    await cdp.screenshot(join(outDir, '04-new-bot.png'))
    await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('换一个'))`, '换一个')
    await cdp.waitFor(`document.querySelector('#new-bot-name')?.value !== ${JSON.stringify(before)}`, 'suggested name changed')
    await cdp.escape()
    await cdp.waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, 'new bot dialog closed')

    // 编辑 Bot 弹窗
    await cdp.click(`document.querySelector('button[aria-label="编辑 odela"]')`, '编辑 odela')
    await cdp.waitFor(`document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('工作目录与 hc 终端名保持不变')`, 'edit dialog')
    await cdp.screenshot(join(outDir, '05-edit-bot.png'))
    await cdp.escape()
    await cdp.waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, 'edit dialog closed')

    // 图片预览
    await cdp.click(`document.querySelector('button[aria-label="预览图片 screenshot.png"]')`, '预览图片')
    await cdp.waitFor(`document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('screenshot.png')`, 'image preview dialog')
    await cdp.screenshot(join(outDir, '06-image-preview.png'))
    await cdp.escape()
    await cdp.waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, 'image preview closed')

    // Settings（通用/偏好/更新/关于）+ 偏好开关 IPC
    await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Settings')`, 'Settings')
    await cdp.waitFor(
      `document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('C:/Users/me/odela-workspace') && document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('v${pkgVersion}') && document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('桌面偏好') && document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('按 Ctrl+Shift+O 显示或隐藏 odela 窗口。') && document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('在 herdr-app 中显示 Bot 终端') && document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('herdr-app 未运行或不可用')`,
      'settings real config/preferences/version',
    )
    await sleep(250)
    await cdp.screenshot(join(outDir, '07-settings.png'))
    await cdp.evaluate(`document.querySelector('#pref-herdr-app-label')?.scrollIntoView({ block: 'center' })`)
    await sleep(200)
    await cdp.screenshot(join(outDir, '07a-settings-herdr.png'))
    await cdp.waitFor(
      `document.querySelector('[role="switch"][aria-labelledby="pref-notifications-label"]') && !document.querySelector('[role="switch"][aria-labelledby="pref-notifications-label"]')?.hasAttribute('disabled')`,
      'notification switch enabled',
    )
    await cdp.click(`document.querySelector('[role="switch"][aria-labelledby="pref-notifications-label"]')`, '桌面通知开关')
    await sleep(400)
    await cdp.waitFor(`document.querySelector('[role="switch"][aria-labelledby="pref-notifications-label"]')?.getAttribute('aria-checked') === 'false'`, 'notification preference toggled')
    await cdp.evaluate(`[...document.querySelectorAll('[data-slot="field-legend"]')].find((el) => el.textContent?.includes('更新'))?.scrollIntoView({ block: 'start' })`)
    await sleep(250)
    await cdp.screenshot(join(outDir, '07b-settings-update.png'))
    await cdp.escape()
    await cdp.waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, 'settings closed')

    // 通过 bots.update 改名（仅显示名）
    await cdp.click(`document.querySelector('button[aria-label="编辑 odela"]')`, '编辑 odela')
    await cdp.waitFor(`document.querySelector('#edit-bot-name')`, 'edit dialog input')
    await cdp.setInput('#edit-bot-name', 'odela-renamed')
    await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('保存修改'))`, '保存修改')
    await cdp.waitFor(`document.body.innerText.includes('odela-renamed')`, 'renamed bot reflected')
    if (daemon.getAudit().update < 1) throw new Error('bots.update was not called')
    await sleep(250)

    // QuestionCard 回答
    await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '先给清单')`, 'question option')
    await cdp.waitFor(`document.body.innerText.includes('已回复')`, 'question answered')
    await sleep(250)
    await cdp.screenshot(join(outDir, '08-question-answered.png'))

    // 删除确认
    await cdp.click(`document.querySelector('button[aria-label="删除 nimbus"]')`, '删除 nimbus')
    await cdp.waitFor(`document.querySelector('[data-slot="alert-dialog-content"]')?.innerText.includes('odela-workspace/nimbus')`, 'delete confirm with workspace')
    await cdp.screenshot(join(outDir, '09-delete-confirm.png'))
    await cdp.escape()
    await cdp.waitFor(`!document.querySelector('[data-slot="alert-dialog-content"]')`, 'delete confirm closed')

    if (cdp.consoleErrors.length > 0) throw new Error(`renderer console errors: ${cdp.consoleErrors.join(' | ')}`)
    console.log('smoke: 通过（隐藏窗口 + M2 搜索/头像/编辑/附件协议/偏好/未读/更新 UI + 无 console error）')
  } finally {
    cdp?.ws.close()
    await terminateElectron()
    try {
      await daemon.close()
    } catch (error) {
      console.warn(`smoke: daemon 清理跳过：${error instanceof Error ? error.message : 'unknown'}`)
    }
    await sleep(150)
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 })
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'unknown'
      console.warn(`smoke: 临时 user-data 目录清理跳过：${code}`)
    }
  }
}

main().catch((error) => {
  console.error(`smoke: 失败 - ${error instanceof Error ? error.message : error}`)
  process.exit(1)
})
