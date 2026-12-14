import { Pressable, StyleSheet, Text, View } from 'react-native';
import Artwork from '../components/Artwork';

export function HomeSleeve({ album, finish, retro, onPress, width, height }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={'Browse ' + album.title}
    style={[styles.aside, { borderColor: finish.rule, backgroundColor: finish.header[0] }]}>
    <View style={styles.print}><Artwork album={album} retro={retro} size={Math.min(150, width * 0.34, height - 112)} /></View>
    <Text numberOfLines={1} style={[styles.title, { color: finish.ink }]}>{album.title}</Text>
    <Text numberOfLines={1} style={[styles.artist, { color: finish.muted }]}>{album.artist}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  aside: { width: '44%', paddingHorizontal: 10, borderLeftWidth: StyleSheet.hairlineWidth,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  print: { marginBottom: 12, transform: [{ rotate: '-4deg' }],
    boxShadow: '2px 4px 6px #18212742' },
  title: { fontWeight: '700', fontSize: 14 },
  artist: { fontSize: 12, marginTop: 2 },
});
