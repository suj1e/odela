import '../global.css'

import { useEffect } from 'react'
import { ActivityIndicator, useColorScheme, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'

import { GluestackUIProvider } from '../src/components/ui/gluestack-ui-provider'
import { usePairStore } from '../src/store/pair-store'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 4_000,
      refetchOnWindowFocus: false,
    },
  },
})

const canvas = { light: '#fbfaf6', dark: '#161618' } as const
const brand = { light: '#0f766e', dark: '#5eead4' } as const

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light'
  const hydrated = usePairStore((state) => state.hydrated)
  const pair = usePairStore((state) => state.pair)
  const hydrate = usePairStore((state) => state.hydrate)

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: canvas[scheme] }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <GluestackUIProvider mode="system">
            <QueryClientProvider client={queryClient}>
              <StatusBar style="auto" />
              {hydrated ? (
                <Stack
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: canvas[scheme] },
                    animation: 'fade',
                  }}
                >
                  <Stack.Screen name="index" />
                  <Stack.Screen name="pair" options={{ animation: 'fade' }} />
                  <Stack.Protected guard={Boolean(pair)}>
                    <Stack.Screen name="sessions/index" />
                    <Stack.Screen name="sessions/[id]" />
                    <Stack.Screen name="sessions/new" />
                    <Stack.Screen name="settings" options={{ animation: 'slide_from_bottom' }} />
                  </Stack.Protected>
                  <Stack.Screen name="+not-found" />
                </Stack>
              ) : (
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                  <ActivityIndicator color={brand[scheme]} />
                </View>
              )}
            </QueryClientProvider>
          </GluestackUIProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
