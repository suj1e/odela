import { Link, Stack } from 'expo-router'

import { Button, ButtonText } from '../src/components/ui/button'
import { Text } from '../src/components/ui/text'
import { VStack } from '../src/components/ui/vstack'

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <VStack className="flex-1 items-center justify-center gap-5 bg-background px-8">
        <Text className="text-center text-xl font-semibold text-foreground">
          This screen does not exist.
        </Text>
        <Link href="/" asChild>
          <Button variant="outline" accessibilityLabel="Go to the start screen">
            <ButtonText>Go to the start screen</ButtonText>
          </Button>
        </Link>
      </VStack>
    </>
  )
}
