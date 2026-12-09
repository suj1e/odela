import { View } from 'react-native'
import { Text } from '@/components/ui/text'
import type { HostUi } from '../workspace/types'

export function HostUiBlocks({
  hostUi,
  placement,
}: {
  hostUi: HostUi
  placement: 'aboveEditor' | 'belowEditor'
}) {
  const statuses = placement === 'aboveEditor' ? Object.entries(hostUi.statuses ?? {}) : []
  const widgets = Object.entries(hostUi.widgets ?? {}).filter(
    ([key, widget]) => key !== 'subagent-async' && widget.placement === placement,
  )
  if (statuses.length === 0 && widgets.length === 0) return null

  return (
    <View className="gap-1 px-3">
      {statuses.length > 0 ? (
        <View className="flex-row flex-wrap gap-1">
          {statuses.map(([key, value]) => (
            <View
              key={key}
              className="rounded-full border border-border/60 bg-surface/60 px-2 py-0.5"
            >
              <Text className="text-[10px] leading-4 text-muted-foreground">{value}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {widgets.length > 0 ? (
        <View className="gap-0.5 rounded-xl border border-border/60 bg-surface/45 px-3 py-2">
          {widgets.flatMap(([key, widget]) =>
            widget.lines.map((line, index) => (
              <Text
                key={`${key}-${index}`}
                className="font-mono text-[10px] leading-4 text-muted-foreground"
              >
                {line}
              </Text>
            )),
          )}
        </View>
      ) : null}
    </View>
  )
}
