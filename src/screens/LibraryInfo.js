import { useImperativeHandle, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import app from '../../app.json';

function bytes(size) {
  if (size < 1024) return size + ' B';
  if (size < 1024 ** 2) return (size / 1024).toFixed(1) + ' KB';
  return (size / 1024 ** 2).toFixed(1) + ' MB';
}

export function LibraryInfo({ notice, storage, catalog, finish, done, actionRef, reduced }) {
  const scroll = useRef(null);
  const offset = useRef(0);
  const size = useRef(0);
  const height = useRef(0);
  useImperativeHandle(actionRef, () => ({
    turn(steps) {
      const next = Math.max(0, Math.min(size.current - height.current, offset.current + steps * 44));
      const count = Math.ceil(Math.abs(next - offset.current) / 44);
      offset.current = next;
      scroll.current?.scrollTo({ y: next, animated: !reduced });
      return count;
    },
  }));
  const audio = catalog.tracks.reduce((sum, t) => sum + (t.externalUri ? 0 : t.size), 0);
  const sizes = new Map(catalog.tracks.map(t => [t.artwork, t.artSize]));
  const artwork = [...sizes.values()].reduce((sum, size) => sum + (size || 0), 0);
  const rows = storage ? [
    ['Songs', catalog.tracks.length], ['Local copies', bytes(audio)], ['Artwork', bytes(artwork)],
    ['Media total', bytes(audio + artwork)],
  ] : [['Rewind', app.expo.version], ['Songs', catalog.tracks.length], ['Albums', catalog.albums.length]];
  return <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      ref={scroll} onLayout={e => { height.current = e.nativeEvent.layout.height; }}
      onContentSizeChange={(_, h) => { size.current = h; }}
      onScroll={e => { offset.current = e.nativeEvent.contentOffset.y; }}
      contentContainerStyle={styles.info}>
    {notice ? <Text selectable style={{ color: finish.ink }}>{notice}</Text> : <>{rows.map(([name, value]) => <View key={name} style={styles.line}>
      <Text style={{ color: finish.ink, fontWeight: '600' }}>{name}</Text>
      <Text style={{ color: finish.ink }}>{value}</Text>
    </View>)}
    <Text style={{ color: finish.muted }}>{storage
      ? 'Hold a song and choose Delete from Library to free space. Originals stay in place.'
      : 'Local music, stored on this device. Turn the wheel to browse. Hold center on a song for options.'}</Text></>}
    <Pressable accessibilityRole="button" onPress={done} style={styles.done}>
      <Text style={{ color: finish.ink, fontWeight: '700' }}>Done</Text>
    </Pressable>
  </ScrollView>;
}

export function SearchBox({ query, update, finish, inputRef }) {
  return <View style={[styles.search, { borderBottomColor: finish.rule }]}>
    <TextInput ref={inputRef} accessibilityLabel="Search music" placeholder="Song, artist or album" autoCorrect={false}
      placeholderTextColor={finish.muted} style={{ flex: 1, color: finish.ink, minHeight: 44, fontSize: 15 }}
      value={query ?? ''} onChangeText={update} returnKeyType="search" submitBehavior="blurAndSubmit" />
    {!!query && <Pressable accessibilityRole="button" onPress={() => update('')} style={styles.done}>
      <Text style={{ color: finish.ink }}>Clear</Text>
    </Pressable>}
  </View>;
}

const styles = StyleSheet.create({
  info: { paddingHorizontal: 14, paddingTop: 10, gap: 8 },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  search: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, borderBottomWidth: 1 },
  done: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
});
