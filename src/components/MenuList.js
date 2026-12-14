import WheelVolume from './WheelVolume';
import { memo, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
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

export default function MenuList({ adjusting, setVolume, menuRef, viewport, reveal, rows, index, finish, activate, reduced, compact, retro, onOptions, current }) {
  const ref = useRef(null);
  const offset = useRef(0);
  const [height, setHeight] = useState(0);
  const { fontScale } = useWindowDimensions();
  const minHeight = Math.max(44, Math.ceil(fontScale * ((rows[0]?.album || rows[0]?.subtitle) ? 34 : 25) + 7));
  const rowHeight = menuRowHeight(height, rows.length, minHeight, compact);

  const last = useRef(null);
  const manual = useRef(false);
  const moving = useRef(false);
  const cursor = useRef(index);
  const callbacks = useRef({ activate, onOptions, setVolume });
  useLayoutEffect(() => {
    callbacks.current = { activate, onOptions, setVolume };
    cursor.current = index;
  });
  useImperativeHandle(menuRef, () => ({
    snapshot() {
      const top = Math.max(0, Math.floor(offset.current / rowHeight));
      return { id: rows[top]?.id, fraction: offset.current / rowHeight - top };
    },
    wheelStart() {
      let from = cursor.current;
      if (manual.current && height) {
        const first = Math.max(0, Math.ceil(offset.current / rowHeight));
        const end = Math.floor((offset.current + height) / rowHeight) - 1;
        from = Math.min(rows.length - 1, Math.max(first, Math.min(end, from)));
      }
      manual.current = false;
      return from;
    },
    moveTo(next) { cursor.current = next; },
  }), [height, rows, rowHeight]);

  // A new index alone is not a request to reveal the selection. In particular,
  // a rescan may insert rows above a listener who is browsing by touch.
  useLayoutEffect(() => {
    if (!height) return;
    const prev = last.current;
    last.current = { reveal, rows, rowHeight };
    const wheel = prev && prev.reveal !== reveal;
    let next = offset.current;
    if (!prev || wheel) {
      const top = !prev && viewport ? rows.findIndex(r => r.id === viewport.id) : -1;
      next = top >= 0 ? (top + viewport.fraction) * rowHeight : revealOffset(index, height, rowHeight, next);
    } else if (prev.rows !== rows && !moving.current && next > 0) {
      const top = Math.floor(next / prev.rowHeight);
      const anchor = prev.rows[top]?.id;
      if (anchor && rows[top]?.id !== anchor) {
        const moved = rows.findIndex(r => r.id === anchor);
        if (moved >= 0) next = (moved + next / prev.rowHeight - top) * rowHeight;
      }
    }
    next = Math.max(0, Math.min(rows.length * rowHeight - height, next));
    if (Math.abs(next - offset.current) > 0.5 && (!moving.current || wheel)) {
      ref.current?.scrollToOffset({ offset: next, animated: !!wheel && !reduced });
      offset.current = next;
    }
  }, [height, rowHeight, index, reduced, reveal, rows, viewport]);

  const renderRow = useCallback(({ item, index: i }) => {
    if (item.action === 'wheelVolume') return <WheelVolume row={item} height={rowHeight}
      active={index === i} adjusting={adjusting} finish={finish}
      select={() => callbacks.current.activate(i)} change={value => callbacks.current.setVolume(value)} />;
    return <MenuRow row={item} i={i} active={index === i} playing={item.id === current}
      callbacks={callbacks} finish={finish} retro={retro} rowHeight={rowHeight} />;
  }, [adjusting, index, current, finish, retro, rowHeight]);
  const layout = useCallback((_, i) => ({ index: i, length: rowHeight, offset: i * rowHeight }), [rowHeight]);
  return <FlatList testID="menu-list" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
    ref={ref} style={styles.list} onLayout={event => setHeight(event.nativeEvent.layout.height)}
    keyboardShouldPersistTaps="handled" data={rows} keyExtractor={rowKey} windowSize={5}
    getItemLayout={layout} scrollEventThrottle={32}
    onScrollBeginDrag={() => { manual.current = moving.current = true; }}
    onScrollEndDrag={() => { moving.current = false; }}
    onMomentumScrollBegin={() => { moving.current = true; }}
    onMomentumScrollEnd={() => { moving.current = false; }}
    onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; }}
    renderItem={renderRow} />;
}

const rowKey = item => item.id;
const MenuRow = memo(function MenuRow({ row, i, active, playing, finish, callbacks, retro, rowHeight }) {
  const color = active ? finish.inverse : finish.ink;
  return <Pressable key={row.id} accessibilityRole={row.action === 'theme' ? 'radio' : row.action === 'membership' ? 'checkbox' : 'button'} accessibilityLabel={row.title} accessibilityHint={row.track ? row.track.artist + '. Hold for track options.' : row.album?.artist}
    accessibilityState={{ selected: active, disabled: !!row.disabled, checked: row.checked }}
    accessibilityValue={row.detail ? { text: row.detail } : undefined} disabled={row.disabled}
    accessibilityActions={row.track ? [{ name: 'options', label: 'Track options' }] : undefined}
    onAccessibilityAction={row.track ? e => {
      if (e.nativeEvent.actionName === 'options') callbacks.current.onOptions(i);
    } : undefined}
    onLongPress={row.track ? () => callbacks.current.onOptions(i) : undefined}
    onPress={() => callbacks.current.activate(i)} style={[styles.row, { height: rowHeight }]}>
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
    {row.track && playing && <Text style={{ color }}>♪</Text>}
    {row.checked && <Text style={{ color, fontWeight: '700' }}>✓</Text>}
    {row.destination && <View testID="category-arrow" style={[styles.chevron, { borderColor: active ? color : finish.muted }]} />}
    {row.track && !row.action && !row.track.unavailable &&
      <View testID="song-play" style={[styles.play, { borderLeftColor: active ? color : finish.muted }]} />}
  </Pressable>;
});

const styles = StyleSheet.create({
  list: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, gap: 7 },
  copy: { flex: 1 },
  label: { fontWeight: '600', fontSize: 15, letterSpacing: -0.25 },
  play: { width: 0, height: 0, borderLeftWidth: 8, borderTopWidth: 5, borderBottomWidth: 5,
    borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  chevron: { height: 6.5, width: 6.5, borderTopWidth: 1.5, borderRightWidth: 1.5, transform: [{ rotate: '45deg' }] },
});
