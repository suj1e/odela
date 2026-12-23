import { createHash } from 'node:crypto'
import { makePng } from './smoke-image.mjs'

export const WORKSPACE_ROOT = 'C:/Users/me/odela-workspace'
export const DATA_DIR = 'C:/Users/me/.odela'
export const PALETTE = ['#3ecf9a', '#9b5cf6', '#ec4fa0', '#3b82f6', '#3fbf6f', '#f97316', '#f2c14e', '#ef5f5f']
export const AVATARS = ['blob-0', 'blob-1', 'blob-2', 'blob-3', 'blob-4']
export const NAME_POOL = ['nimbus', 'willow', 'mochi', 'quartz', 'ember', 'juniper', 'sora', 'hazel']
export const iso = (ms) => new Date(ms).toISOString()
export const sha = (buffer) => createHash('sha256').update(buffer).digest('hex')

export function createState() {
  const now = Date.now()
  const min = 60_000
  const png = makePng()
  const imageAttachment = {
    id: 'a_aaaa00000001',
    name: 'screenshot.png',
    mime: 'image/png',
    size: png.length,
    sha256: sha(png),
    kind: 'image',
  }
  const blobs = new Map([['odela/a_aaaa00000001', { buffer: png, mime: 'image/png' }]])
  const messages = new Map([
    [
      'odela',
      [
        { id: 'm_a1', ts: iso(now - 6 * min), role: 'bot', kind: 'text', text: '早上好，我是 odela。把要做的事发给我，我会安排 worker 去干，需要你拍板时再来找你。' },
        { id: 'm_a2', ts: iso(now - 5 * min), role: 'user', kind: 'text', text: '帮我更新一下发布页的续航文案。' },
        { id: 'm_a3', ts: iso(now - 4 * min), role: 'bot', kind: 'text', text: '我先确认一下产品规格，再给你方案。', attachments: [imageAttachment] },
        { id: 'm_a4', ts: iso(now - 3 * min), role: 'bot', kind: 'question', text: '关于发布页续航文案：我打算先改公开部分并跑一遍回归测试。是直接动手，还是先给你一份改动清单？', options: ['直接动手', '先给清单'], answered: false },
      ],
    ],
    [
      'b_nimbus',
      [
        { id: 'm_b1', ts: iso(now - 20 * min), role: 'user', kind: 'text', text: '整理这周的会议纪要。' },
        { id: 'm_b2', ts: iso(now - 18 * min), role: 'bot', kind: 'text', text: '已经整理完三份纪要，发到你的文档目录了。' },
      ],
    ],
  ])
  const lastOf = (id) => messages.get(id)?.at(-1) ?? null
  const bots = [
    { id: 'odela', name: 'odela', color: '#3ecf9a', avatar: 'blob-4', workspace: `${WORKSPACE_ROOT}/odela`, agent: 'pi', terminal_ref: 't7', created_at: iso(now - 2 * 86400_000), status: 'working', last_message: lastOf('odela'), unread_count: 2, last_read_message_id: 'm_a2' },
    { id: 'b_nimbus', name: 'nimbus', color: '#9b5cf6', avatar: 'blob-1', workspace: `${WORKSPACE_ROOT}/nimbus`, agent: 'pi', terminal_ref: 't8', created_at: iso(now - 86400_000), status: 'blocked', last_message: lastOf('b_nimbus'), unread_count: 1, last_read_message_id: 'm_b1' },
  ]
  return { bots, messages, blobs, audit: { markRead: 0, search: 0, update: 0, import: 0, context: 0 } }
}

