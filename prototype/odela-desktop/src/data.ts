import type { AppState, Bot, Message } from './types'

export const PALETTE = [
  '#3ecf9a', // mint
  '#9b5cf6', // violet
  '#ec4fa0', // pink
  '#3b82f6', // blue
  '#3fbf6f', // green
  '#f97316', // orange
  '#f2c14e', // amber
  '#ef5f5f', // coral
]

const NAME_POOL = [
  'Nimbus',
  'Pebble',
  'Lumen',
  'Ember',
  'Mochi',
  'Quartz',
  'Willow',
  'Atlas',
  'Juniper',
  'Clover',
  'Echo',
  'Hazel',
  'Maple',
  'Nori',
  'Opal',
  'Poppy',
  'Rune',
  'Sora',
  'Tango',
  'Wren',
  'Yuzu',
  'Zephyr',
]

export function uid(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${rand}`
}

export function randomBotName(existing: string[]): string {
  const taken = new Set(existing.map((n) => n.toLowerCase()))
  const available = NAME_POOL.filter((n) => !taken.has(`${n} bot`))
  const pool = available.length ? available : NAME_POOL
  const base = pool[Math.floor(Math.random() * pool.length)]
  let name = `${base} Bot`
  let i = 2
  while (taken.has(name.toLowerCase())) {
    name = `${base} ${i++} Bot`
  }
  return name
}

export function randomColor(existing: string[] = []): string {
  const unused = PALETTE.filter((c) => !existing.includes(c))
  const pool = unused.length ? unused : PALETTE
  return pool[Math.floor(Math.random() * pool.length)]
}

export function excerpt(text: string, max = 28): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

export function makeMessage(
  botId: string,
  role: Message['role'],
  text: string,
  extra: Partial<Message> = {},
): Message {
  return {
    id: uid('msg'),
    botId,
    role,
    kind: 'text',
    text,
    ts: Date.now(),
    ...extra,
  }
}

export function greetingFor(botName: string): string {
  return `嗨，我是 ${botName}。有什么要交给我的？我会安排 worker 去做，需要你拍板时再来找你。`
}

export function ackFor(userText: string): string {
  return `收到。我先看了一下「${excerpt(userText, 22)}」，准备拆成几步交给 worker。开始前有个地方想跟你确认。`
}

export function questionFor(userText: string): { text: string; options: string[] } {
  return {
    text: `关于「${excerpt(userText, 22)}」：我打算先改公开部分并跑一遍回归测试。是直接动手，还是先给你一份改动清单？`,
    options: ['直接动手', '先给清单'],
  }
}

const REPLIES = [
  (t: string) => `好，已经在处理「${excerpt(t, 20)}」了。worker 跑完我就把结果发你。`,
  (_t: string) => '明白了，我把它排进队列，有进展或者需要你拍板时我再来找你。',
  (t: string) => `收到，关于「${excerpt(t, 20)}」我让 worker 先做一轮，确认没问题再往下走。`,
]

export function replyFor(turn: number, userText: string): string {
  const fn = REPLIES[(Math.max(1, turn) - 2) % REPLIES.length]
  return fn(userText)
}

export function answerReplyFor(answer: string): string {
  return `好，就按「${excerpt(answer, 18)}」来。我这就交给 worker，做完回来汇报。`
}

function seedTasks(now: number) {
  const min = 60 * 1000
  const defaultBot: Bot = {
    id: 'bot-default',
    name: 'default',
    color: '#3ecf9a',
    createdAt: now - 2 * 24 * 60 * min,
  }
  const launchBot: Bot = {
    id: 'bot-launch',
    name: 'Launch Bot',
    color: '#9b5cf6',
    createdAt: now - 24 * 60 * min,
  }
  const copyBot: Bot = {
    id: 'bot-copy',
    name: 'Copy Bot',
    color: '#3fbf6f',
    createdAt: now - 12 * 60 * min,
  }

  const messages: Record<string, Message[]> = {
    'bot-default': [
      {
        id: 'seed-default-1',
        botId: 'bot-default',
        role: 'bot',
        kind: 'text',
        text: '早上好，我是 default。把要做的事发给我，我会安排 worker 去干，需要你拍板时再来找你。',
        ts: now - 6 * min,
      },
    ],
    'bot-launch': [
      {
        id: 'seed-launch-1',
        botId: 'bot-launch',
        role: 'bot',
        kind: 'text',
        text: '提醒一下：Pendel Arc 耳机发布页上的续航还写着 32 小时，这周改成了 40 小时，产品页、零售卡片和 press kit 都还是旧数字。',
        ts: now - 66 * min,
      },
      {
        id: 'seed-launch-2',
        botId: 'bot-launch',
        role: 'user',
        kind: 'text',
        text: '啊，幸好你发现了。工程确认是 40 吗？',
        ts: now - 64 * min,
      },
      {
        id: 'seed-launch-3',
        botId: 'bot-launch',
        role: 'bot',
        kind: 'text',
        text: '确认了，降噪开启下是 40 小时。我已经把改动推上去，并通知了 Benji 和 Lena。',
        ts: now - 63 * min,
      },
    ],
    'bot-copy': [
      {
        id: 'seed-copy-1',
        botId: 'bot-copy',
        role: 'user',
        kind: 'text',
        text: '把发布邮件和 press kit 一起更新一下。',
        ts: now - 182 * min,
      },
      {
        id: 'seed-copy-2',
        botId: 'bot-copy',
        role: 'bot',
        kind: 'text',
        text: '已经更新完所有发布邮件，press kit 里的旧数据也替换掉了。需要我顺手检查一下官网文案吗？',
        ts: now - 181 * min,
      },
    ],
  }

  return {
    version: 1 as const,
    bots: [defaultBot, launchBot, copyBot],
    messages,
    flow: {
      'bot-default': { turn: 0 },
      'bot-launch': { turn: 2 },
      'bot-copy': { turn: 2 },
    },
    selectedBotId: 'bot-default',
  }
}

export function createSeedState(): AppState {
  return seedTasks(Date.now())
}

export function ensureStateShape(input: unknown): AppState | null {
  if (!input || typeof input !== 'object') return null
  const s = input as Partial<AppState>
  if (s.version !== 1 || !Array.isArray(s.bots) || typeof s.messages !== 'object' || !s.messages) {
    return null
  }
  const bots = s.bots.filter(
    (b): b is Bot =>
      !!b && typeof b.id === 'string' && typeof b.name === 'string' && typeof b.color === 'string',
  )
  const messages: Record<string, Message[]> = {}
  for (const bot of bots) {
    const list = (s.messages as Record<string, Message[]>)[bot.id]
    messages[bot.id] = Array.isArray(list) ? list : []
  }
  const flow: AppState['flow'] = {}
  for (const bot of bots) {
    const f = s.flow?.[bot.id]
    flow[bot.id] = { turn: typeof f?.turn === 'number' ? f.turn : 0 }
  }
  const selected =
    typeof s.selectedBotId === 'string' && bots.some((b) => b.id === s.selectedBotId)
      ? s.selectedBotId
      : bots[0]?.id ?? null
  return { version: 1, bots, messages, flow, selectedBotId: selected }
}
