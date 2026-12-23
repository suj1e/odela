// 契约常量（contracts/README.md）：默认调色板与语义颜色名。
export const BOT_PALETTE = [
  { value: '#3ecf9a', label: '薄荷绿' },
  { value: '#9b5cf6', label: '紫罗兰' },
  { value: '#ec4fa0', label: '玫红' },
  { value: '#3b82f6', label: '蓝' },
  { value: '#3fbf6f', label: '绿' },
  { value: '#f97316', label: '橙' },
  { value: '#f2c14e', label: '琥珀' },
  { value: '#ef5f5f', label: '珊瑚红' },
] as const

export const BOT_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/

export const PRODUCT_NAME = 'odela'
