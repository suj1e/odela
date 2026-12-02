import { useEffect } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { StyleSheet, useUnistyles } from 'react-native-unistyles'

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

export default function RootLayout() {
  const hydrated = usePairStore((state) => state.hydrated)
  const pair = usePairStore((state) => state.pair)
  const hydrate = usePairStore((state) => state.hydrate)
  const { theme } = useUnistyles()

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: theme.colors.canvas }]}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <BottomSheetModalProvider>
            <StatusBar style="auto" />
            {hydrated ? (
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: theme.colors.canvas },
                  animation: 'fade',
                }}
              >
                <Stack.Screen name="index" />
                <Stack.Screen name="pair" options={{ animation: 'fade' }} />
                <Stack.Protected guard={Boolean(pair)}>
                  <Stack.Screen name="sessions/index" />
                  <Stack.Screen name="sessions/[id]" />
                  <Stack.Screen name="settings" options={{ animation: 'slide_from_bottom' }} />
                </Stack.Protected>
                <Stack.Screen name="+not-found" />
              </Stack>
            ) : (
              <View style={[styles.root, styles.center]}>
                <ActivityIndicator color={theme.colors.brand} />
              </View>
            )}
          </BottomSheetModalProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flex: 1,
    backgroundColor: theme.colors.canvas,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
}))
