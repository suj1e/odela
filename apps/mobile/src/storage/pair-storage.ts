import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'

import { PairPayloadSchema, type PairPayload } from '../workspace/pair'

const PAIR_KEY = 'odela.mobile.pair'
const webKey = PAIR_KEY

export const loadStoredPair = async (): Promise<PairPayload | null> => {
  let raw: string | null = null
  if (Platform.OS === 'web') {
    raw = globalThis.localStorage?.getItem(webKey) ?? null
  } else {
    raw = await SecureStore.getItemAsync(PAIR_KEY)
  }
  if (!raw) return null
  try {
    const parsed = PairPayloadSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export const storePair = async (pair: PairPayload): Promise<void> => {
  const raw = JSON.stringify(pair)
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(webKey, raw)
    return
  }
  await SecureStore.setItemAsync(PAIR_KEY, raw, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  })
}

export const clearStoredPair = async (): Promise<void> => {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.removeItem(webKey)
    return
  }
  await SecureStore.deleteItemAsync(PAIR_KEY)
}
