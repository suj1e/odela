import type { BrowserInteractiveElement } from '../../shared/browser'

const MAX_ELEMENTS = 200
const MAX_MATCHES = 100

/** Runs inside the untrusted page; no app bindings are exposed there. */
export const SNAPSHOT_SCRIPT = `(() => {
  const INTERACTIVE = [
    'a[href]',
    'button',
    'input:not([type="hidden"])',
    'select',
    'textarea',
    'summary',
    '[role="button"]',
    '[role="link"]',
    '[role="checkbox"]',
    '[role="radio"]',
    '[role="switch"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[contenteditable="true"]',
    '[tabindex]:not([tabindex="-1"])'
  ].join(',')

  const escape = (value) => {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value)
    return String(value).replace(/[^a-zA-Z0-9_-]/g, '\\\\$&')
  }

  const refFor = (element) => {
    if (element.id) return '#' + escape(element.id)
    const parts = []
    let node = element
    let depth = 0
    while (node && node.nodeType === 1 && depth < 4) {
      let part = node.tagName.toLowerCase()
      if (node.parentElement) {
        const tag = node.tagName.toLowerCase()
        const siblings = Array.from(node.parentElement.children).filter(
          (sibling) => sibling.tagName.toLowerCase() === tag
        )
        if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')'
      }
      parts.unshift(part)
      node = node.parentElement
      depth += 1
    }
    return parts.join(' > ')
  }

  const roleFor = (element) => {
    const explicit = element.getAttribute('role')
    if (explicit) return explicit.trim()
    const tag = element.tagName.toLowerCase()
    if (tag === 'a') return 'link'
    if (tag === 'button' || tag === 'summary') return 'button'
    if (tag === 'select') return 'combobox'
    if (tag === 'textarea') return 'textbox'
    if (tag === 'input') {
      const type = (element.getAttribute('type') || 'text').toLowerCase()
      if (type === 'checkbox') return 'checkbox'
      if (type === 'radio') return 'radio'
      if (type === 'range') return 'slider'
      if (type === 'number') return 'spinbutton'
      if (type === 'search') return 'searchbox'
      if (type === 'button' || type === 'submit' || type === 'reset' || type === 'image') {
        return 'button'
      }
      return 'textbox'
    }
    if (element.isContentEditable) return 'textbox'
    return 'generic'
  }

  const squash = (value) => (value || '').replace(/\\s+/g, ' ').trim().slice(0, 160)

  const nameFor = (element) => {
    const aria = element.getAttribute('aria-label')
    if (aria) return squash(aria)

    const labelledBy = element.getAttribute('aria-labelledby')
    if (labelledBy) {
      const label = labelledBy
        .split(/\\s+/)
        .map((id) => {
          const node = document.getElementById(id)
          return node ? node.textContent : ''
        })
        .join(' ')
      const text = squash(label)
      if (text) return text
    }

    if (element.labels && element.labels.length > 0) {
      const text = squash(
        Array.from(element.labels)
          .map((label) => label.textContent)
          .join(' ')
      )
      if (text) return text
    }

    for (const attribute of ['placeholder', 'title', 'alt']) {
      const value = element.getAttribute(attribute)
      if (value) return squash(value)
    }

    const text = squash(element.innerText || element.textContent)
    if (text) return text

    const href = element.getAttribute('href')
    if (href) return squash(href)
    return ''
  }

  const valueFor = (element) => {
    if ('value' in element && typeof element.value === 'string' && element.value) {
      return element.value.slice(0, 160)
    }
    if (element.isContentEditable) return squash(element.textContent)
    return ''
  }

  const visible = (element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility !== 'hidden' &&
      style.display !== 'none' &&
      Number(style.opacity) !== 0
    )
  }

  const elements = []
  for (const element of document.querySelectorAll(INTERACTIVE)) {
    if (elements.length >= ${MAX_ELEMENTS}) break
    if (!visible(element)) continue
    const record = {
      ref: refFor(element),
      role: roleFor(element),
      name: nameFor(element),
      tag: element.tagName.toLowerCase()
    }
    const value = valueFor(element)
    if (value) record.value = value
    elements.push(record)
  }
  return elements
})()`

/** Collects short text snippets around each match for the control protocol. */
export function collectMatchesScript(text: string, matchCase: boolean): string {
  return `(() => {
    const query = ${JSON.stringify(text)}
    if (!query) return []
    const needle = ${matchCase ? 'query' : 'query.toLowerCase()'}
    const matches = []
    const root = document.body || document.documentElement
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement
        if (!parent || !node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT
        if (parent.closest('script, style, noscript, template')) return NodeFilter.FILTER_REJECT
        return NodeFilter.FILTER_ACCEPT
      }
    })

    let node = walker.nextNode()
    while (node && matches.length < ${MAX_MATCHES}) {
      const raw = node.nodeValue || ''
      const haystack = ${matchCase ? 'raw' : 'raw.toLowerCase()'}
      let index = haystack.indexOf(needle)
      while (index !== -1 && matches.length < ${MAX_MATCHES}) {
        const start = Math.max(0, index - 32)
        const end = Math.min(raw.length, index + query.length + 32)
        const snippet = raw.slice(start, end).replace(/\\s+/g, ' ').trim()
        matches.push(
          (start > 0 ? '…' : '') + snippet + (end < raw.length ? '…' : '')
        )
        index = haystack.indexOf(needle, index + query.length)
      }
      node = walker.nextNode()
    }
    return matches
  })()`
}

export function clickScript(selector: string): string {
  return `(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    if (!element) return false
    element.scrollIntoView({ block: 'center', inline: 'center' })
    if (typeof element.focus === 'function') element.focus()
    if (typeof element.click === 'function') element.click()
    else element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
    return true
  })()`
}

export function fillScript(selector: string, text: string): string {
  return `(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    if (!element) return false
    if (typeof element.focus === 'function') element.focus()
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      const prototype = Object.getPrototypeOf(element)
      const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
      if (setter) setter.call(element, ${JSON.stringify(text)})
      else element.value = ${JSON.stringify(text)}
      element.dispatchEvent(new Event('input', { bubbles: true }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }
    if (element instanceof HTMLSelectElement) {
      element.value = ${JSON.stringify(text)}
      element.dispatchEvent(new Event('input', { bubbles: true }))
      element.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }
    if (element.isContentEditable) {
      element.textContent = ${JSON.stringify(text)}
      element.dispatchEvent(new InputEvent('input', { bubbles: true }))
      return true
    }
    return false
  })()`
}

export function focusScript(selector: string): string {
  return `(() => {
    const element = document.querySelector(${JSON.stringify(selector)})
    if (!element) return false
    element.scrollIntoView({ block: 'center', inline: 'center' })
    if (typeof element.focus === 'function') element.focus()
    return true
  })()`
}

export function normalizeSnapshotElements(value: unknown): BrowserInteractiveElement[] {
  if (!Array.isArray(value)) return []

  const elements: BrowserInteractiveElement[] = []
  for (const raw of value.slice(0, MAX_ELEMENTS)) {
    if (!raw || typeof raw !== 'object') continue
    const element = raw as Record<string, unknown>
    if (
      typeof element.ref !== 'string' ||
      typeof element.role !== 'string' ||
      typeof element.name !== 'string' ||
      typeof element.tag !== 'string'
    ) {
      continue
    }
    const record: BrowserInteractiveElement = {
      ref: element.ref,
      role: element.role,
      name: element.name,
      tag: element.tag
    }
    if (typeof element.value === 'string' && element.value) record.value = element.value
    elements.push(record)
  }
  return elements
}

export function normalizeMatches(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((match): match is string => typeof match === 'string' && match.length > 0)
    .slice(0, MAX_MATCHES)
}
