import type { ModelPickerResult } from '@shared/chat'

export const previewModelPicker: ModelPickerResult = {
  rows: [
    {
      provider: 'magpie',
      id: 'auto/deepseek-v4.1-flash',
      name: 'DeepSeek V4.1 Flash · routing group',
      role: 'Fast general work',
      thinking: ['off', 'low', 'medium', 'high', 'xhigh'],
      thinkingLevel: 'high',
      current: true
    },
    {
      provider: 'magpie',
      id: 'auto/opus-4.6',
      name: 'Opus 4.6',
      role: 'Deep code review',
      thinking: ['off', 'low', 'medium', 'high', 'xhigh', 'max'],
      thinkingLevel: 'medium'
    },
    {
      provider: 'magpie',
      id: 'auto/gpt-5.2-codex',
      name: 'GPT-5.2 Codex',
      role: 'Code and tools',
      thinking: ['minimal', 'low', 'medium', 'high', 'xhigh'],
      thinkingLevel: 'high'
    },
    {
      provider: 'pi',
      id: 'claude-sonnet-4.6',
      name: 'Claude Sonnet 4.6',
      role: 'Balanced coding',
      thinking: ['off', 'low', 'medium', 'high'],
      thinkingLevel: 'high'
    },
    {
      provider: 'omp',
      id: 'gemini-3-pro',
      name: 'Gemini 3 Pro',
      role: 'Long context',
      thinking: ['auto', 'off', 'low', 'medium', 'high'],
      thinkingLevel: 'auto'
    },
    {
      provider: 'pi',
      id: 'gpt-5.2',
      name: 'GPT-5.2',
      role: 'General work'
    }
  ],
  recent: 1,
  total: 6,
  thinkingLevels: ['off', 'low', 'medium', 'high', 'xhigh'],
  thinkingLevel: 'high',
  auto: false
}
