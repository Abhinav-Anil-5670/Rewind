import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Artwork from './Artwork';

export function revealOffset(index, height, rowHeight, offset) {
  const top = index * rowHeight;
  return Math.max(0, Math.min(top, Math.max(offset, top + rowHeight - height)));
}

export function menuRowHeight(height, count, minHeight, fillMenu) {
  if (!height || !count) return minHeight;
  const visible = Math.max(1, Math.floor(height / minHeight));
  if (!fillMenu && count <= visible) return minHeight;
  return Math.max(minHeight, height / Math.min(visible, count));
}

export default function MenuList({ rows, index, finish, activate, reduced, compact, retro, onOptions, current }) {
  const ref = useRef(null);
  const offset = useRef(0);
  const [height, setHeight] = useState(0);
  const { fontScale } = useWindowDimensions();
  const minHeight = Math.max(44, Math.ceil(fontScale * ((rows[0]?.album || rows[0]?.subtitle) ? 34 : 25) + 7));
  const rowHeight = menuRowHeight(height, rows.length, minHeight, compact);

  useEffect(() => {
    if (!height) return;
    const next = revealOffset(index, height, rowHeight, offset.current);
    if (next !== offset.current) {
      ref.current?.scrollToOffset({ offset: next, animated: !reduced });
      offset.current = next;
    }
  }, [height, rowHeight, index, reduced]);

  return <FlatList testID="menu-list" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
    ref={ref} style={styles.list} onLayout={event => setHeight(event.nativeEvent.layout.height)}
    keyboardShouldPersistTaps="handled" data={rows} keyExtractor={item => item.id} windowSize={5}
    getItemLayout={(_, i) => ({ index: i, length: rowHeight, offset: i * rowHeight })}
    scrollEventThrottle={16} onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; }}
    renderItem={({ item: row, index: i }) => {
      const active = index === i;
      const color = active ? finish.inverse : finish.ink;
      return <Pressable key={row.id} accessibilityRole={row.action === 'theme' ? 'radio' : row.action === 'membership' ? 'checkbox' : 'button'} accessibilityLabel={row.title} accessibilityHint={row.track ? row.track.artist + '. Hold for track options.' : row.album?.artist}
        accessibilityState={{ selected: active, disabled: !!row.disabled, checked: row.checked }}
        accessibilityValue={row.detail ? { text: row.detail } : undefined} disabled={row.disabled}
        accessibilityActions={row.track ? [{ name: 'options', label: 'Track options' }] : undefined}
        onAccessibilityAction={row.track ? e => {
          if (e.nativeEvent.actionName === 'options') onOptions(i);
        } : undefined}
        onLongPress={row.track ? () => onOptions(i) : undefined}
        onPress={() => activate(i)} style={[styles.row, { height: rowHeight }]}>
        {active && <LinearGradient pointerEvents="none" colors={finish.active} style={StyleSheet.absoluteFill} />}
        {row.album && <Artwork album={row.album} retro={retro} size={34} />}
        <View style={styles.copy}>
          <Text numberOfLines={1} style={[styles.label, { color, opacity: row.disabled && !active ? 0.6 : 1 }]}>
            {row.title}
          </Text>
          {(row.album || row.subtitle) && <Text numberOfLines={1} style={{ color: active ? color : finish.muted, fontSize: 11 }}>
            {row.subtitle ?? row.album.artist}
          </Text>}
        </View>
        {row.detail && <Text style={{ color: active ? color : finish.muted, fontSize: 13 }}>{row.detail}</Text>}
        {row.track && row.id === current && <Text style={{ color }}>♪</Text>}
        {row.checked && <Text style={{ color, fontWeight: '700' }}>✓</Text>}
        {(row.destination || (row.track && !row.action)) && <View style={[styles.chevron, { borderColor: active ? color : finish.muted }]} />}
      </Pressable>;
    }} />;
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, gap: 7 },
  copy: { flex: 1 },
  label: { fontWeight: '600', fontSize: 15, letterSpacing: -0.25 },
  chevron: { height: 6.5, width: 6.5, borderTopWidth: 1.5, borderRightWidth: 1.5, transform: [{ rotate: '45deg' }] },
});
