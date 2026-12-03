import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import {
  Check,
  CircleDashed,
  FileCode,
  FlaskConical,
  Layers,
  Terminal,
  X
} from 'lucide-react'
import type { WorkspaceTool } from '@shared/protocol'
import { CodeBlock, CodeBlockContent } from '@/components/ui/code-block'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle
} from '@/components/ui/trace'

type TestResult = NonNullable<WorkspaceTool['testResults']>[number]

export function TestResultsBlock({
  results
}: {
  results: TestResult[]
}): React.JSX.Element | null {
  const { t } = useTranslation()
  if (results.length === 0) return null
  const failed = results.filter((result) => result.status === 'failed').length
  const skipped = results.filter((result) => result.status === 'skipped').length
  const title = `${t('chat.tools.tests.ran', { count: results.length })}${
    failed > 0 ? t('chat.tools.tests.failedSuffix', { count: failed }) : ''
  }${skipped > 0 ? t('chat.tools.tests.skippedSuffix', { count: skipped }) : ''}`
  const suites = groupSuites(results)

  return (
    <Trace className="my-1">
      <TraceCollapsible defaultOpen={failed > 0}>
        <TraceCollapsibleTrigger>
          <TraceLine status={failed > 0 ? 'error' : undefined}>
            <TraceIcon>
              <FlaskConical />
            </TraceIcon>
            <TraceTitle>{title}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {suites.map(([suite, tests]) => {
              const counts = countTests(tests)
              if (!suite) {
                return tests.map((test, index) => (
                  <TestRow key={`${test.name}-${index}`} test={test} />
                ))
              }
              return (
                <TraceCollapsible key={suite} defaultOpen={counts.failed > 0}>
                  <TraceCollapsibleTrigger>
                    <TraceLine status={counts.failed > 0 ? 'error' : undefined}>
                      <TraceIcon>
                        <FileCode />
                      </TraceIcon>
                      <TraceTitle>
                        {t('chat.tools.tests.suite', {
                          suite,
                          counts: formatCounts(counts, t)
                        })}
                      </TraceTitle>
                    </TraceLine>
                  </TraceCollapsibleTrigger>
                  <TraceCollapsibleContent>
                    <Trace>
                      {tests.map((test, index) => (
                        <TestRow key={`${test.name}-${index}`} test={test} />
                      ))}
                    </Trace>
                  </TraceCollapsibleContent>
                </TraceCollapsible>
              )
            })}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}

function TestRow({ test }: { test: TestResult }): React.JSX.Element {
  const { t } = useTranslation()
  if (test.status === 'failed') {
    return (
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine status="error">
            <TraceIcon>
              <X />
            </TraceIcon>
            <TraceTitle>{test.name}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          {test.message ? (
            <CodeBlock size="sm">
              <CodeBlockContent wrap className="max-h-64">
                {test.message}
              </CodeBlockContent>
            </CodeBlock>
          ) : null}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    )
  }

  return (
    <TraceLine>
      <TraceIcon>
        {test.status === 'skipped' ? <CircleDashed /> : <Check />}
      </TraceIcon>
      <TraceTitle>
        {test.status === 'skipped'
          ? t('chat.tools.tests.skipped', { name: test.name })
          : test.name}
      </TraceTitle>
    </TraceLine>
  )
}

function groupSuites(results: TestResult[]): Array<[string, TestResult[]]> {
  const groups = new Map<string, TestResult[]>()
  for (const result of results) {
    const key = result.suite ?? ''
    const rows = groups.get(key) ?? []
    rows.push(result)
    groups.set(key, rows)
  }
  return [...groups.entries()]
}

function countTests(tests: TestResult[]): { total: number; failed: number; skipped: number } {
  return {
    total: tests.length,
    failed: tests.filter((test) => test.status === 'failed').length,
    skipped: tests.filter((test) => test.status === 'skipped').length
  }
}

function formatCounts(
  { total, failed, skipped }: ReturnType<typeof countTests>,
  t: TFunction
): string {
  return [
    t('chat.tools.tests.counts', { count: total }),
    failed > 0 ? t('chat.tools.tests.failedSuffix', { count: failed }) : '',
    skipped > 0 ? t('chat.tools.tests.skippedSuffix', { count: skipped }) : ''
  ]
    .filter(Boolean)
    .join('')
}

export function StackTraceBlock({ stack }: { stack: string }): React.JSX.Element | null {
  const { t } = useTranslation()
  const lines = stack
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return null

  const [error, ...rawFrames] = lines
  const frames = rawFrames.map(parseFrame)
  const appFrames = frames.filter((frame) => !frame.internal)
  const internalFrames = frames.filter((frame) => frame.internal)

  return (
    <TraceCollapsible defaultOpen>
      <TraceCollapsibleTrigger>
        <TraceLine status="error">
          <TraceIcon>
            <Terminal />
          </TraceIcon>
          <TraceTitle>{t('chat.tools.stack.failed', { error })}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="flex flex-col gap-2">
        <CodeBlock variant="destructive" size="sm">
          <CodeBlockContent wrap>{error}</CodeBlockContent>
        </CodeBlock>
        <Trace>
          {appFrames.map((frame) => (
            <TraceLine key={frame.line}>
              <TraceIcon>
                <FileCode />
              </TraceIcon>
              <TraceTitle>{frameLabel(frame)}</TraceTitle>
            </TraceLine>
          ))}
          {internalFrames.length > 0 ? (
            <TraceCollapsible>
              <TraceCollapsibleTrigger>
                <TraceLine>
                  <TraceIcon>
                    <Layers />
                  </TraceIcon>
                  <TraceTitle>{t('chat.tools.stack.frames', { count: internalFrames.length })}</TraceTitle>
                </TraceLine>
              </TraceCollapsibleTrigger>
              <TraceCollapsibleContent>
                <CodeBlock size="sm">
                  <CodeBlockContent wrap className="max-h-64">
                    {internalFrames.map((frame) => frame.line).join('\n')}
                  </CodeBlockContent>
                </CodeBlock>
              </TraceCollapsibleContent>
            </TraceCollapsible>
          ) : null}
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

interface StackFrame {
  line: string
  name?: string
  file?: string
  lineNumber?: string
  internal: boolean
}

function parseFrame(line: string): StackFrame {
  const match = line.match(/^at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?$/)
  const internal = line.includes('node_modules') || line.includes('node:')
  if (!match) return { line, internal }
  return {
    line,
    ...(match[1] ? { name: match[1] } : {}),
    file: match[2],
    lineNumber: match[3],
    internal
  }
}

function frameLabel(frame: StackFrame): string {
  if (!frame.file) return frame.line
  const location = frame.lineNumber ? `${frame.file}:${frame.lineNumber}` : frame.file
  return frame.name ? `${frame.name} in ${location}` : location
}
