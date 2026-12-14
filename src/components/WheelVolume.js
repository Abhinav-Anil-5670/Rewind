import { useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { wheelLevel } from '../audio/clicks';

export default function WheelVolume({ row, height, active, adjusting, finish, select, change }) {
  const width = useRef(0);
  const pending = useRef(null);
  const value = row.value;
  const ink = active ? finish.inverse : finish.ink;
  function level(x) {
    if (!Number.isFinite(x) || width.current <= 12) return null;
    return wheelLevel(100 * (x - 6) / (width.current - 12));
  }
  function preview(event) {
    const next = level(event.x);
    if (next === null || next === pending.current) return;
    pending.current = next;
    change(next, false);
  }
  // Horizontal intent claims the track. Vertical movement belongs to Settings.
  const pan = usePanGesture({
    enabled: !row.disabled, disableReanimated: true, maxPointers: 1,
    activeOffsetX: [-4, 4], failOffsetY: [-8, 8],
    onActivate: preview,
    onUpdate: preview,
    onDeactivate(event) {
      // Android may coalesce the final move. Only trust a valid release point.
      const last = event.canceled ? pending.current : level(event.x) ?? pending.current;
      pending.current = null;
      if (last !== null) change(last);
    },
  });
  const tap = useTapGesture({
    enabled: !row.disabled, disableReanimated: true,
    onActivate(event) {
      const next = level(event.x);
      if (next !== null) change(next);
    },
  });
  const gesture = useExclusiveGestures(pan, tap);
  return <View style={{ height, opacity: row.disabled ? 0.55 : 1 }}>
    {active && <LinearGradient pointerEvents="none" colors={finish.active} style={{ position: 'absolute', inset: 0 }} />}
    <View accessible accessibilityRole="adjustable" accessibilityLabel={row.title}
      accessibilityHint="Swipe up or down to adjust, or select and turn the wheel"
      accessibilityState={{ selected: active, disabled: row.disabled }}
      accessibilityValue={{ min: 0, max: 100, now: value, text: value + '%' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => {
        if (!row.disabled) change(wheelLevel(value + (e.nativeEvent.actionName === 'increment' ? 5 : -5)));
      }}
      style={{ flex: 1, paddingHorizontal: 11 }}>
      <Pressable disabled={row.disabled} onPress={select} style={{ flexDirection: 'row', paddingTop: 2 }}>
        <Text numberOfLines={1} style={{ color: ink, fontWeight: '600', fontSize: 13, flex: 1 }}>{row.title}</Text>
        <Text style={{ color: ink, fontSize: 13 }}>{adjusting ? '‹ ' + value + '% ›' : value + '%'}</Text>
      </Pressable>
      <GestureDetector gesture={gesture}>
        <View testID="wheel-slider" style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 6 }}
          onLayout={e => { width.current = e.nativeEvent.layout.width; }}>
          <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: finish.rule }}>
            <View style={{ width: value + '%', height: 4, borderRadius: 2, backgroundColor: ink }} />
            <View style={{ position: 'absolute', left: value + '%', top: -4, marginLeft: -6,
              width: 12, height: 12, borderRadius: 6, backgroundColor: ink }} />
          </View>
        </View>
      </GestureDetector>
    </View>
  </View>;
}
