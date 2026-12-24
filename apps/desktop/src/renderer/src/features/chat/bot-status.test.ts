import { describe, expect, it } from 'vitest'
import { botStatusPresentation } from './bot-status'

describe('botStatusPresentation', () => {
  it.each([
    ['working', '任务进行中', 'brand'],
    ['idle', '空闲', 'muted'],
    ['done', '已完成', 'brand'],
    ['blocked', '已阻塞', 'destructive'],
    ['error', '出错', 'destructive'],
    [null, '暂无状态', 'muted'],
  ] as const)('maps %s to label/tone without fabricating state', (status, label, tone) => {
    expect(botStatusPresentation(status)).toEqual({ label, tone })
  })
})
