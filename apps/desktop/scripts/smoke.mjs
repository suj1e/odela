// smoke：隐藏窗口 Electron + 临时 M2 smoke daemon；CDP 截图/焦点/关键交互与控制台错误检查。
// 用法：node apps/desktop/scripts/smoke.mjs
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startSmokeDaemon } from './smoke-daemon.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const outDir = join(root, 'out', 'smoke')
const port = 9300 + (process.pid % 500)
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms))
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

async function waitForTarget() {
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`)
      const targets = await response.json()
      const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl)
      if (page) return page.webSocketDebuggerUrl
    } catch {
      // Electron 调试端口尚未就绪
    }
    await sleep(250)
  }
  throw new Error('Electron CDP target not available')
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url)
    this.nextId = 1
    this.pending = new Map()
    this.consoleErrors = []
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.id && this.pending.has(message.id)) {
        const { resolve: resolveCall, reject } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) reject(new Error(message.error.message))
        else resolveCall(message.result)
        return
      }
      if (message.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(message.params.exceptionDetails?.text ?? 'exception')
      }
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        this.consoleErrors.push(message.params.args?.map((arg) => arg.value ?? arg.description).join(' '))
      }
    })
  }

  async open() {
    if (this.ws.readyState === WebSocket.OPEN) return
    await new Promise((resolveOpen, reject) => {
      this.ws.addEventListener('open', resolveOpen, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
  }

  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolveCall, reject) => {
      this.pending.set(id, { resolve: resolveCall, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    return result.result?.value
  }

  async waitFor(expression, label, timeout = 8_000) {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      if (await this.evaluate(`Boolean(${expression})`)) return
      await sleep(150)
    }
    throw new Error(`timeout waiting for ${label}`)
  }

  async click(expression, label) {
    const clicked = await this.evaluate(
      `(() => { const el = ${expression}; if (!el) return false; el.click(); return true })()`,
    )
    if (!clicked) throw new Error(`click target missing: ${label}`)
    await sleep(300)
  }

  async press(key, code, virtualKey, modifiers = 0) {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await this.send('Input.dispatchKeyEvent', {
        type,
        key,
        code,
        windowsVirtualKeyCode: virtualKey,
        modifiers,
      })
    }
    await sleep(200)
  }

  async escape() {
    await this.press('Escape', 'Escape', 27)
  }

  async setInput(selector, value) {
    const ok = await this.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)})
      if (!el) return false
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
      setter.call(el, ${JSON.stringify(value)})
      el.dispatchEvent(new Event('input', { bubbles: true }))
      return true
    })()`)
    if (!ok) throw new Error(`input missing: ${selector}`)
    await sleep(120)
  }

  async screenshot(name) {
    const result = await this.send('Page.captureScreenshot', { format: 'png' })
    const file = join(outDir, name)
    await writeFile(file, Buffer.from(result.data, 'base64'))
    console.log(`smoke: 截图 ${file}`)
  }
}

async function focusAudit(cdp) {
  const findings = []
  for (let step = 0; step < 8; step += 1) {
    await cdp.press('Tab', 'Tab', 9)
    const finding = await cdp.evaluate(`(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const cs = getComputedStyle(el)
      return {
        label: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 24) || el.tagName,
        outline: cs.outlineStyle,
        shadow: cs.boxShadow,
        shadowOpaque: cs.boxShadow !== 'none' && (cs.boxShadow.match(/[0-9.]+px/g) ?? []).some((value) => parseFloat(value) > 0),
        focusVisible: el.matches(':focus-visible'),
      }
    })()`)
    if (!finding) continue
    findings.push(finding)
    if (finding.focusVisible && (finding.outline !== 'none' || finding.shadowOpaque)) {
      throw new Error(`focus shell on ${finding.label}: outline=${finding.outline} shadow=${finding.shadow}`)
    }
  }
  await cdp.evaluate(`document.activeElement?.blur?.()`)
  console.log(`smoke: 焦点自检 ${findings.length} 个控件，无 outline/box-shadow 壳`)
}

async function main() {
  build()
  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })
  const profile = mkdtempSync(join(tmpdir(), 'odela-smoke-profile-'))
  const daemon = await startSmokeDaemon()
  const electronPath = require('electron')
  console.log('smoke: 启动隐藏窗口 Electron（--hidden / ODELA_SMOKE_HIDDEN=1）')
  const child = spawn(electronPath, [`--remote-debugging-port=${port}`, '.', '--hidden'], {
    cwd: root,
    env: {
      ...process.env,
      ODELA_SOCKET: daemon.endpoint,
      ODELA_SMOKE_HIDDEN: '1',
      APPDATA: join(profile, 'appdata'),
      LOCALAPPDATA: join(profile, 'localappdata'),
      XDG_CONFIG_HOME: join(profile, 'config'),
    },
    stdio: 'ignore',
    windowsHide: true,
  })
  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    try { child.kill() } catch {}
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    }
  }
  process.once('exit', cleanup)
  process.once('SIGINT', () => { cleanup(); process.exit(130) })
  process.once('SIGTERM', () => { cleanup(); process.exit(143) })
  let cdp
  try {
    const wsUrl = await waitForTarget()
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
    await cdp.screenshot('01-odela-question.png')
    await focusAudit(cdp)

    // 搜索 + 消息定位
    await cdp.evaluate(`document.querySelector('input[aria-label="搜索 Bot"]')?.focus()`)
    await cdp.setInput('input[aria-label="搜索 Bot"]', '发布')
    await cdp.waitFor(`document.querySelectorAll('[data-slot="command-item"]').length > 0`, 'search results')
    await sleep(300)
    await cdp.screenshot('02-search-results.png')
    await cdp.press('ArrowDown', 'ArrowDown', 40)
    await cdp.press('Enter', 'Enter', 13)
    await cdp.waitFor(`document.querySelector('.search-hit-highlight')`, 'message jump highlight')
    await sleep(250)
    await cdp.screenshot('03-search-jump.png')
    if (daemon.getAudit().search < 1 || daemon.getAudit().context < 1) throw new Error('search/context not called')

    // 新建 Bot（头像图案/换一个）
    await cdp.click(`document.querySelector('button[aria-label="新建 Bot"]')`, '新建 Bot')
    await cdp.waitFor(`document.querySelector('[data-slot="dialog-content"]')`, 'new bot dialog')
    await cdp.waitFor(`document.querySelector('#new-bot-name')?.value.length > 0`, 'suggested bot name')
    const before = await cdp.evaluate(`document.querySelector('#new-bot-name')?.value`)
    await cdp.waitFor(`document.querySelectorAll('[aria-label^="选择头像图案"]').length === 5`, 'avatar pattern options')
    await cdp.screenshot('04-new-bot.png')
    await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('换一个'))`, '换一个')
    await cdp.waitFor(`document.querySelector('#new-bot-name')?.value !== ${JSON.stringify(before)}`, 'suggested name changed')
    await cdp.escape()
    await cdp.waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, 'new bot dialog closed')

    // 编辑 Bot 弹窗
    await cdp.click(`document.querySelector('button[aria-label="编辑 odela"]')`, '编辑 odela')
    await cdp.waitFor(`document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('工作目录与 hc 终端名保持不变')`, 'edit dialog')
    await cdp.screenshot('05-edit-bot.png')
    await cdp.escape()
    await cdp.waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, 'edit dialog closed')

    // 图片预览
    await cdp.click(`document.querySelector('button[aria-label="预览图片 screenshot.png"]')`, '预览图片')
    await cdp.waitFor(`document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('screenshot.png')`, 'image preview dialog')
    await cdp.screenshot('06-image-preview.png')
    await cdp.escape()
    await cdp.waitFor(`!document.querySelector('[data-slot="dialog-content"]')`, 'image preview closed')

    // Settings（通用/偏好/更新/关于）+ 偏好开关 IPC
    await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Settings')`, 'Settings')
    await cdp.waitFor(
      `document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('C:/Users/me/odela-workspace') && document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('v${pkgVersion}') && document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('桌面偏好')`,
      'settings real config/preferences/version',
    )
    await sleep(250)
    await cdp.screenshot('07-settings.png')
    await cdp.click(`document.querySelector('[role="switch"][aria-labelledby="pref-notifications-label"]')`, '桌面通知开关')
    await cdp.waitFor(`document.querySelector('[role="switch"][aria-labelledby="pref-notifications-label"]')?.getAttribute('aria-checked') === 'false'`, 'notification preference toggled')
    await cdp.evaluate(`[...document.querySelectorAll('[data-slot="field-legend"]')].find((el) => el.textContent?.includes('更新'))?.scrollIntoView({ block: 'start' })`)
    await sleep(250)
    await cdp.screenshot('07b-settings-update.png')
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
    await cdp.screenshot('08-question-answered.png')

    // 删除确认
    await cdp.click(`document.querySelector('button[aria-label="删除 nimbus"]')`, '删除 nimbus')
    await cdp.waitFor(`document.querySelector('[data-slot="alert-dialog-content"]')?.innerText.includes('odela-workspace/nimbus')`, 'delete confirm with workspace')
    await cdp.screenshot('09-delete-confirm.png')
    await cdp.escape()
    await cdp.waitFor(`!document.querySelector('[data-slot="alert-dialog-content"]')`, 'delete confirm closed')

    if (cdp.consoleErrors.length > 0) throw new Error(`renderer console errors: ${cdp.consoleErrors.join(' | ')}`)
    console.log('smoke: 通过（隐藏窗口 + M2 搜索/头像/编辑/附件协议/偏好/未读/更新 UI + 无 console error）')
  } finally {
    cdp?.ws.close()
    cleanup()
    await daemon.close()
    rmSync(profile, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(`smoke: 失败 - ${error instanceof Error ? error.message : error}`)
  process.exit(1)
})
