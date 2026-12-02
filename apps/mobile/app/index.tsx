import { Redirect } from 'expo-router'

import { usePairStore } from '../src/store/pair-store'

export default function Index() {
  const pair = usePairStore((state) => state.pair)
  return <Redirect href={pair ? '/sessions' : '/pair'} />
}
