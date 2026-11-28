export const APPROVAL_LABELS: Record<string, string> = {
  'always-ask': '每次询问',
  write: '自动接受编辑',
  yolo: '完全访问',
  auto: '自动'
}

export const APPROVAL_MODES = [
  ['always-ask', '每次询问'],
  ['write', '自动接受编辑'],
  ['yolo', '完全访问']
] as const
