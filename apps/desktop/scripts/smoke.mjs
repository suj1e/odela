// smoke：启动临时 smoke daemon + Electron 应用，通过 CDP 截图/检查控制台错误。
// 用法：node apps/desktop/scripts/smoke.mjs
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startSmokeDaemon } from './smoke-daemon.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const outDir = join(root, 'out', 'smoke')
const port = 9300 + (process.pid % 500)

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms))
}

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
      // Electron 尚未启动调试端口。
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
    const result = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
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
    const clicked = await this.evaluate(`(() => { const el = ${expression}; if (!el) return false; el.click(); return true })()`)
    if (!clicked) throw new Error(`click target missing: ${label}`)
    await sleep(350)
  }

  async keyEscape() {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await this.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    }
    await sleep(350)
  }

  async screenshot(name) {
    const result = await this.send('Page.captureScreenshot', { format: 'png' })
    const file = join(outDir, name)
    await writeFile(file, Buffer.from(result.data, 'base64'))
    console.log(`smoke: 截图 ${file}`)
  }
}

async function main() {
  build()
  await rm(outDir, { recursive: true, force: true })
  await mkdir(outDir, { recursive: true })
  const daemon = await startSmokeDaemon()
  const electronPath = require('electron')
  console.log('smoke: 启动隐藏窗口 Electron（--hidden / ODELA_SMOKE_HIDDEN=1）')
  const child = spawn(electronPath, [`--remote-debugging-port=${port}`, '.', '--hidden'], {
    cwd: root,
    env: { ...process.env, ODELA_SOCKET: daemon.endpoint, ODELA_SMOKE_HIDDEN: '1' },
    stdio: 'ignore',
    windowsHide: true,
  })
  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    try { child.kill() } catch {}
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      })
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
    await cdp.waitFor(`document.querySelector('[data-slot="sidebar"]') && document.querySelector('[data-slot="sidebar-menu-button"][data-active="true"]')?.innerText.includes('odela')`, 'odela bot loaded')
    await sleep(500)
    const avatar = await cdp.evaluate(`(() => { const el = document.querySelector('[data-slot="sidebar-menu-button"] [data-blob-avatar]'); if (!el) return null; const r = el.getBoundingClientRect(); const s = el.querySelector('svg')?.getBoundingClientRect(); return { span: r.width, svg: s?.width ?? 0 } })()`)
    if (!avatar || avatar.svg < 32) throw new Error(`sidebar avatar too small: ${JSON.stringify(avatar)}`)
    console.log(`smoke: 侧栏头像 ${avatar.svg}px (span ${avatar.span}px)`)
    await cdp.screenshot('01-odela-question.png')

    // 焦点自检：Tab 走查前若干控件，计算样式必须无 outline/box-shadow 壳。
    const focusFindings = []
    for (let step = 0; step < 8; step += 1) {
      for (const type of ['rawKeyDown', 'keyUp']) {
        await cdp.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
      }
      await sleep(260)
      const finding = await cdp.evaluate(`(() => {
        const el = document.activeElement
        if (!el || el === document.body) return null
        const cs = getComputedStyle(el)
        return {
          label: el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 24) || el.tagName,
          outline: cs.outlineStyle,
          shadow: cs.boxShadow,
          shadowOpaque: cs.boxShadow !== 'none' && cs.boxShadow.split(',').some((part) => !/ 0px 0px 0px 0px$/.test(part.trim())),
          focusVisible: el.matches(':focus-visible'),
        }
      })()`)
      if (!finding) continue
      focusFindings.push(finding)
      if (finding.focusVisible && (finding.outline !== 'none' || finding.shadowOpaque)) {
        throw new Error(`focus shell on ${finding.label}: outline=${finding.outline} shadow=${finding.shadow}`)
      }
    }
    console.log(`smoke: 焦点自检 ${focusFindings.length} 个控件，无 outline/box-shadow 壳`)
    await cdp.evaluate(`document.activeElement?.blur?.()`)
    await sleep(100)

    await cdp.click(`document.querySelector('button[aria-label="新建 Bot"]')`, '新建 Bot')
    await cdp.waitFor(`document.querySelector('[data-slot="dialog-content"]')`, 'new bot dialog')
    await cdp.waitFor(`document.querySelector('#new-bot-name')?.value.length > 0`, 'suggested bot name')
    await sleep(250)
    await cdp.screenshot('02-new-bot.png')

    // 换一个（bots.suggest）验证数据来自 daemon。
    const before = await cdp.evaluate(`document.querySelector('#new-bot-name')?.value`)
    await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('换一个'))`, '换一个')
    await cdp.waitFor(`document.querySelector('#new-bot-name')?.value !== ${JSON.stringify(before)}`, 'suggested name changed')
    await cdp.keyEscape()

    await cdp.click(`document.querySelector('button[aria-label="删除 nimbus"]')`, '删除 nimbus')
    await cdp.waitFor(`document.querySelector('[data-slot="alert-dialog-content"]')?.innerText.includes('odela-workspace/nimbus')`, 'delete confirm with workspace')
    await cdp.screenshot('03-delete-confirm.png')
    await cdp.keyEscape()

    await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Settings')`, 'Settings')
    await cdp.waitFor(`document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('C:/Users/me/odela-workspace') && document.querySelector('[data-slot="dialog-content"]')?.innerText.includes('v0.1.0')`, 'settings real config + product version')
    await sleep(250)
    await cdp.screenshot('04-settings.png')
    await cdp.keyEscape()

    // 回答 QuestionCard：回执更新为「已回复」，答案以用户气泡出现。
    await cdp.click(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '先给清单')`, 'question option')
    await cdp.waitFor(`document.body.innerText.includes('已回复')`, 'question answered')
    await sleep(250)
    await cdp.screenshot('05-question-answered.png')

    if (cdp.consoleErrors.length > 0) {
      throw new Error(`renderer console errors: ${cdp.consoleErrors.join(' | ')}`)
    }
    console.log('smoke: 通过（隐藏窗口截图 + 真实 RPC/事件 + 无 renderer console error）')
  } finally {
    cdp?.ws.close()
    cleanup()
    await daemon.close()
  }
}

main().catch((error) => {
  console.error(`smoke: 失败 - ${error instanceof Error ? error.message : error}`)
  process.exit(1)
})
