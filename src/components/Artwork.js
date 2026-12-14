import { memo, useState } from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const inks = [['#d29663', '#713e38'], ['#6b899b', '#20324b'], ['#9da47a', '#385447'], ['#b18b99', '#513752']];

function Artwork({ album, retro, size }) {
  const [loaded, setLoaded] = useState(null);
  const [failed, setFailed] = useState(null);
  const uri = album.cover?.uri;
  const box = { height: size, width: size };
  const seed = album.title.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const fallback = <LinearGradient accessible={false} colors={retro ? ['#a6b580', '#425337'] : inks[seed % inks.length]}
    style={[box, styles.print]}>
    <View style={[styles.disc, { borderWidth: Math.max(1, size * 0.04) }]}>
      <Text style={{ color: '#ffffffd0', fontSize: size * 0.32 }}>♪</Text>
    </View>
  </LinearGradient>;
  // Unmount a failed request. Rescan publishes a fresh cover object even
  // when it restores the same content-addressed URI.
  if (!uri || failed === album.cover) return fallback;
  return <View style={[box, styles.print, retro && styles.lcd]}>
    {loaded !== uri && fallback}
    <Image key={uri} accessible={false} source={album.cover} style={StyleSheet.absoluteFill}
      resizeMethod="resize" fadeDuration={0} onLoad={() => setLoaded(uri)} onError={() => { setLoaded(null); setFailed(album.cover); }} />
    {retro && (Platform.OS !== 'android' || Platform.Version >= 29) && <View pointerEvents="none" style={styles.tint} />}
  </View>;
}

const styles = StyleSheet.create({
  lcd: { isolation: 'isolate' },
  tint: { ...StyleSheet.absoluteFill, backgroundColor: '#93a87a', mixBlendMode: 'color' },
  print: { alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: '#00000040' },
  disc: { width: '72%', aspectRatio: 1, borderRadius: 500, backgroundColor: '#14191ec0',
    alignItems: 'center', justifyContent: 'center', borderColor: '#ffffff30' },
});

export default memo(Artwork);
