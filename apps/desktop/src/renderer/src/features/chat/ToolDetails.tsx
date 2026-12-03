import type { TFunction } from 'i18next'
import type { WorkspaceTool } from '@shared/protocol'
import {
  Bot,
  FileCode,
  FlaskConical,
  ListTodo,
  Search,
  Terminal,
  Wrench
} from 'lucide-react'
import { CodeBlock, CodeBlockContent } from '@/components/ui/code-block'
import { StackTraceBlock, TestResultsBlock } from './ToolResults'
import { RichImage } from './RichImage'

export function ToolDetails({ tool }: { tool: WorkspaceTool }): React.JSX.Element | null {
  const diff = toolDiff(tool)
  const media = toolMedia(tool)
  const summary = toolSummary(tool)
  const output = toolOutput(tool)
  const testResults = tool.testResults ?? testResultsFromResult(tool.result)
  const stack = tool.stack ?? tool.error?.message ?? stackFromResult(tool.result)

  if (!tool.intent && !summary && !diff && !output && !testResults?.length && !stack && !media && !tool.images?.length) {
    return null
  }

  return (
    <>
      {tool.intent ? <p className="mb-2 text-xs">{tool.intent}</p> : null}
      {!summary && tool.input ? (
        <CodeBlock size="sm">
          <CodeBlockContent wrap className="max-h-40">
            {preview(tool.input)}
          </CodeBlockContent>
        </CodeBlock>
      ) : null}
      {diff ? (
        <CodeBlock size="sm">
          <CodeBlockContent wrap className="max-h-64">
            {diff}
          </CodeBlockContent>
        </CodeBlock>
      ) : null}
      {output ? (
        <CodeBlock size="sm">
          <CodeBlockContent wrap className="max-h-64">
            {output}
          </CodeBlockContent>
        </CodeBlock>
      ) : null}
      {testResults?.length ? <TestResultsBlock results={testResults} /> : null}
      {stack ? <StackTraceBlock stack={stack} /> : null}
      {media ? (
        <img
          src={media}
          alt=""
          className="mt-2 max-h-64 rounded-lg border border-border object-contain"
          referrerPolicy="no-referrer"
        />
      ) : null}
      {tool.images?.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {tool.images.map((image, index) => (
            <RichImage key={`${tool.id}-image-${index}`} image={image} compact />
          ))}
        </div>
      ) : null}
    </>
  )
}

export function toolHasDetails(tool: WorkspaceTool): boolean {
  return Boolean(
    tool.intent ||
      toolSummary(tool) ||
      toolDiff(tool) ||
      toolOutput(tool) ||
      tool.testResults?.length ||
      testResultsFromResult(tool.result)?.length ||
      tool.stack ||
      tool.error?.message ||
      stackFromResult(tool.result) ||
      toolMedia(tool) ||
      Boolean(tool.images?.length)
  )
}

export function ToolGlyph({ tool }: { tool: WorkspaceTool }): React.JSX.Element {
  const name = tool.name.toLowerCase()
  if (['bash', 'shell', 'exec', 'command', 'terminal', 'powershell', 'debug'].some((item) => name.includes(item))) {
    return <Terminal />
  }
  if (['read', 'write', 'edit', 'file', 'apply_patch'].some((item) => name.includes(item))) {
    return <FileCode />
  }
  if (['grep', 'glob', 'find', 'search', 'lsp', 'github'].some((item) => name.includes(item))) {
    return <Search />
  }
  if (['task', 'wait', 'subagent'].some((item) => name.includes(item))) {
    return <Bot />
  }
  if (name.includes('todo')) return <ListTodo />
  if (name.includes('test')) return <FlaskConical />
  return <Wrench />
}

export function toolStatus(tool: WorkspaceTool): 'running' | 'error' | undefined {
  if (tool.status === 'running') return 'running'
  if (tool.status === 'failed' || tool.status === 'cancelled') return 'error'
  return undefined
}

export function toolTitle(tool: WorkspaceTool, t: TFunction): string {
  const summary = toolSummary(tool)
  const key =
    tool.status === 'running'
      ? 'chat.tools.running'
      : tool.status === 'failed'
        ? 'chat.tools.failed'
        : 'chat.tools.ran'
  const title = t(key, { name: tool.name })
  return summary ? `${title} · ${summary}` : title
}

export function toolSummary(tool: WorkspaceTool): string | null {
  const input = tool.input
  if (!input) return null
  for (const key of ['command', 'path', 'file', 'query', 'pattern']) {
    const value = input[key]
    if (typeof value === 'string' && value.trim()) return value
  }
  return null
}

function testResultsFromResult(result: WorkspaceTool['result']): WorkspaceTool['testResults'] {
  if (!result) return undefined
  if (Array.isArray(result.suites)) return flattenSuites(result.suites)
  if (!Array.isArray(result.testResults)) return undefined
  if (result.testResults.some((item) => isRecord(item) && Array.isArray(item.tests))) {
    return flattenSuites(result.testResults)
  }
  return result.testResults.filter(
    (item): item is NonNullable<WorkspaceTool['testResults']>[number] =>
      Boolean(item) && typeof item === 'object' && typeof item.name === 'string'
  )
}

type SuiteLike = { name?: unknown; tests?: unknown }

function flattenSuites(suites: unknown[]): NonNullable<WorkspaceTool['testResults']> {
  const results: NonNullable<WorkspaceTool['testResults']> = []
  for (const suite of suites) {
    if (!isRecord(suite) || !Array.isArray(suite.tests)) continue
    const suiteName = typeof suite.name === 'string' ? suite.name : undefined
    for (const test of suite.tests) {
      if (!isRecord(test) || typeof test.name !== 'string') continue
      if (test.status !== 'passed' && test.status !== 'failed' && test.status !== 'skipped') {
        continue
      }
      results.push({
        name: test.name,
        status: test.status,
        ...(typeof test.durationMs === 'number' ? { durationMs: test.durationMs } : {}),
        ...(typeof test.message === 'string' ? { message: test.message } : {}),
        ...(suiteName ? { suite: suiteName } : {})
      })
    }
  }
  return results
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function stackFromResult(result: WorkspaceTool['result']): string | undefined {
  if (!result) return undefined
  if (typeof result.stack === 'string') return result.stack
  if (typeof result.stderr === 'string' && /\n\s+at\s/.test(result.stderr)) return result.stderr
  return undefined
}

function toolOutput(tool: WorkspaceTool): string | null {
  const result = tool.result ?? tool.partialResult
  if (!result) return null
  for (const key of ['stdout', 'stderr', 'text', 'message']) {
    const value = result[key]
    if (typeof value === 'string' && value.trim()) return value
  }
  const content = result.content
  if (!Array.isArray(content)) return null
  const text = content
    .map((block) =>
      block && typeof block === 'object' && typeof (block as { text?: unknown }).text === 'string'
        ? (block as { text: string }).text
        : ''
    )
    .join('\n')
    .trim()
  return text || null
}

function toolDiff(tool: WorkspaceTool): string | null {
  const result = tool.result
  if (!result) return null
  for (const key of ['diff', 'patch', 'unifiedDiff']) {
    const value = result[key]
    if (typeof value === 'string' && value.trim()) return value
  }
  return null
}

function toolMedia(tool: WorkspaceTool): string | null {
  const result = tool.result
  if (!result) return null
  const url = result.url
  if (typeof url === 'string' && /^https?:\/\//.test(url)) return url
  return null
}

function preview(value: unknown): string {
  const text = JSON.stringify(value, null, 2)
  return text.length > 1200 ? `${text.slice(0, 1200)}\n…` : text
}
