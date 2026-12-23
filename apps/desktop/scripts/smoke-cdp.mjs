// smoke CDP 辅助：不显示可见窗口的情况下做 DOM 断言、键盘/点击与截图。
export const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms))

export async function waitForTarget(port) {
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

export class Cdp {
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

  async screenshot(file) {
    const result = await this.send('Page.captureScreenshot', { format: 'png' })
    await (await import('node:fs/promises')).writeFile(file, Buffer.from(result.data, 'base64'))
    console.log(`smoke: 截图 ${file}`)
  }
}

export async function focusAudit(cdp) {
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
        shadowOpaque: cs.boxShadow !== 'none' && (cs.boxShadow.match(/[0-9.]+px/g) ?? []).some((value) => parseFloat(value) > 0),
        focusVisible: el.matches(':focus-visible'),
      }
    })()`)
    if (!finding) continue
    findings.push(finding)
    if (finding.focusVisible && (finding.outline !== 'none' || finding.shadowOpaque)) {
      throw new Error(`focus shell on ${finding.label}: outline=${finding.outline} shadowOpaque=${finding.shadowOpaque}`)
    }
  }
  await cdp.evaluate(`document.activeElement?.blur?.()`)
  console.log(`smoke: 焦点自检 ${findings.length} 个控件，无 outline/box-shadow 壳`)
}
