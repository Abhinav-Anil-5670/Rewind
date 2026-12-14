import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { wheelLevel } from '../audio/clicks';

export default function WheelVolume({ row, height, active, adjusting, finish, select, change }) {
  const [drag, setDrag] = useState(null);
  const width = useRef(0);
  const value = drag ?? row.value;
  const ink = active ? finish.inverse : finish.ink;
  const level = event => wheelLevel(100 * (event.nativeEvent.locationX - 6) / Math.max(1, width.current - 12));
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
      <View testID="wheel-slider" style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 6 }}
        onLayout={e => { width.current = e.nativeEvent.layout.width; }}
        onStartShouldSetResponder={() => !row.disabled}
        onResponderGrant={e => setDrag(level(e))}
        onResponderMove={e => setDrag(level(e))}
        onResponderTerminate={() => setDrag(null)}
        onResponderRelease={e => { change(level(e)); setDrag(null); }}>
        <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: finish.rule }}>
          <View style={{ width: value + '%', height: 4, borderRadius: 2, backgroundColor: ink }} />
          <View style={{ position: 'absolute', left: value + '%', top: -4, marginLeft: -6,
            width: 12, height: 12, borderRadius: 6, backgroundColor: ink }} />
        </View>
      </View>
    </View>
  </View>;
}
