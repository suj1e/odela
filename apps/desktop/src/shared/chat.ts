export interface ModelPickerRole {
  role: string
  label: string
  auto: boolean
}

export interface ModelPickerRow {
  provider: string
  id: string
  name: string
  role?: string
  roles?: ModelPickerRole[]
  thinking?: string[]
  thinkingLevel?: string
  overContext?: boolean
  current?: boolean
}

export interface ModelPickerResult {
  rows: ModelPickerRow[]
  recent: number
  total: number
  thinkingLevels: string[]
  thinkingLevel: string
  auto: boolean
}
