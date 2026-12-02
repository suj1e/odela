import { z } from 'zod'

/** Exact QR payload shape agreed for the mobile MVP. */
export const PairPayloadSchema = z.object({
  v: z.literal(1),
  baseUrl: z
    .string()
    .min(1)
    .refine((value) => /^https?:\/\/[^\s/]+/i.test(value), 'baseUrl must be an http(s) URL'),
  token: z.string().min(1),
  name: z.string().min(1),
  protocolVersion: z.string().min(1),
})
export type PairPayload = z.infer<typeof PairPayloadSchema>

export const normalizeBaseUrl = (value: string): string => value.trim().replace(/\/+$/, '')

export const parsePairPayload = (value: unknown): PairPayload => {
  const result = PairPayloadSchema.safeParse(value)
  if (!result.success) {
    const issue = result.error.issues[0]
    const path = issue?.path.join('.') || 'payload'
    throw new Error(`Invalid pairing payload (${path}): ${issue?.message ?? 'unknown error'}`)
  }
  const pair = result.data
  return { ...pair, baseUrl: normalizeBaseUrl(pair.baseUrl), token: pair.token.trim() }
}

export const parsePairJson = (text: string): PairPayload => {
  let decoded: unknown
  try {
    decoded = JSON.parse(text)
  } catch {
    throw new Error('Pairing payload is not valid JSON.')
  }
  return parsePairPayload(decoded)
}

export const buildManualPair = (baseUrl: string, token: string): PairPayload =>
  parsePairPayload({
    v: 1,
    baseUrl: normalizeBaseUrl(baseUrl),
    token: token.trim(),
    name: 'odela',
    protocolVersion: '1.0.0',
  })

export const maskBaseUrl = (baseUrl: string): string => {
  const match = /^(https?:\/\/[^/]+)(\/.*)?$/i.exec(baseUrl)
  if (!match) return baseUrl
  const rest = match[2] ?? ''
  return `${match[1]}${rest.replace(/\/c\/[^/]+/, '/c/…')}`
}

/** Stable non-reversible key for query caches; never exposes the token. */
export const connectionKey = (pair: PairPayload): string => {
  const input = `${pair.baseUrl}\u0000${pair.token}`
  let hash = 2166136261
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `${pair.name}:${(hash >>> 0).toString(36)}`
}
