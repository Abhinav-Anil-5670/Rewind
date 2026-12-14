import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import app from '../../app.json';

function bytes(size) {
  if (size < 1024) return size + ' B';
  if (size < 1024 ** 2) return (size / 1024).toFixed(1) + ' KB';
  return (size / 1024 ** 2).toFixed(1) + ' MB';
}

export function LibraryInfo({ storage, catalog, finish, done }) {
  const audio = catalog.tracks.reduce((sum, t) => sum + (t.externalUri ? 0 : t.size), 0);
  const sizes = new Map(catalog.tracks.map(t => [t.artwork, t.artSize]));
  const artwork = [...sizes.values()].reduce((sum, size) => sum + (size || 0), 0);
  const rows = storage ? [
    ['Songs', catalog.tracks.length], ['Local copies', bytes(audio)], ['Artwork', bytes(artwork)],
    ['Media total', bytes(audio + artwork)],
  ] : [['Rewind', app.expo.version], ['Songs', catalog.tracks.length], ['Albums', catalog.albums.length]];
  return <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.info}>
    {rows.map(([name, value]) => <View key={name} style={styles.line}>
      <Text style={{ color: finish.ink, fontWeight: '600' }}>{name}</Text>
      <Text style={{ color: finish.ink }}>{value}</Text>
    </View>)}
    <Text style={{ color: finish.muted }}>{storage
      ? 'Hold a song and choose Delete from Library to free space. Originals stay in place.'
      : 'Local music, stored on this device. Turn the wheel to browse. Hold center on a song for options.'}</Text>
    <Pressable accessibilityRole="button" onPress={done} style={styles.done}>
      <Text style={{ color: finish.ink, fontWeight: '700' }}>Done</Text>
    </Pressable>
  </ScrollView>;
}

export function SearchBox({ query, update, finish }) {
  return <View style={[styles.search, { borderBottomColor: finish.rule }]}>
    <TextInput accessibilityLabel="Search music" placeholder="Song, artist or album" autoCorrect={false}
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
