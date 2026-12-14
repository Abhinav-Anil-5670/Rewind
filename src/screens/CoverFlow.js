import { memo, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Artwork from '../components/Artwork';

const Sleeve = memo(function Sleeve({ album, position, index, size, retro, reduced }) {
  const motion = useAnimatedStyle(() => {
    const d = index - position.get();
    const turn = Math.max(-1, Math.min(1, d));
    return {
      opacity: Math.max(0, 1 - Math.abs(d) * 0.26),
      zIndex: Math.round(100 - Math.abs(d) * 10),
      transform: [{ perspective: 550 }, { translateX: d * size * 0.67 },
        { rotateY: (reduced ? 0 : -turn * 52) + 'deg' }, { scale: 1 - Math.abs(turn) * 0.18 }],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.sleeve, { width: size, height: size }, motion]}>
    <Artwork album={album} retro={retro} size={size} />
  </Animated.View>;
});

export default function CoverFlow({ albums, index, changeIndex, openAlbum, width, finish, retro, reduced }) {
  const [height, setHeight] = useState(160);
  const size = Math.max(1, Math.min(width * 0.47, height * 0.89));
  const cursor = useSharedValue(index);
  const origin = useSharedValue(index);
  const last = albums.length - 1;
  useEffect(() => {
    cursor.set(withTiming(index, { duration: reduced ? 0 : 190 }));
  }, [index, cursor, reduced]);

  const swipe = usePanGesture({
    activeOffsetX: [-8, 8], failOffsetY: [-20, 20],
    onActivate() { 'worklet'; origin.set(cursor.get()); },
    onUpdate(e) {
      'worklet';
      cursor.set(Math.max(0, Math.min(last, origin.get() - e.translationX / size)));
    },
    onDeactivate(e) {
      'worklet';
      const projected = cursor.get() - Math.max(-0.6, Math.min(0.6, e.velocityX / 1400));
      const next = e.canceled ? index : Math.max(0, Math.min(last, Math.round(projected)));
      // A committed selection already animates through the index effect.
      if (next === index) cursor.set(withTiming(next, { duration: reduced ? 0 : 170 }));
      else scheduleOnRN(changeIndex, next);
    },
  });

  const album = albums[index];
  const start = Math.max(0, index - 5);
  return <LinearGradient colors={finish.gallery} style={styles.gallery}>
    <View style={styles.stage} onLayout={e => setHeight(e.nativeEvent.layout.height)}>
      <GestureDetector gesture={swipe}>
        <View style={[styles.deck, { width, height }]}>
          {albums.slice(start, index + 6).map((a, i) => <Sleeve key={a.id} album={a} index={start + i} position={cursor}
            size={size} retro={retro} reduced={reduced} />)}
        </View>
      </GestureDetector>
    </View>
    <View style={styles.caption}>
      <Pressable accessibilityRole="button" accessibilityLabel="Previous album" disabled={index === 0}
        onPress={() => changeIndex(index - 1)} style={styles.arrow}>
        <Text style={{ color: finish.galleryInk, opacity: index === 0 ? 0.3 : 1, fontSize: 23 }}>‹</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={'Open ' + album.title} onPress={() => openAlbum(index)}
        style={styles.title}>
        <Text numberOfLines={1} style={[styles.name, { color: finish.galleryInk }]}>{album.title}</Text>
        <Text numberOfLines={1} style={{ fontSize: 12, color: finish.galleryInk }}>{album.artist}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Next album" disabled={index === last}
        onPress={() => changeIndex(index + 1)} style={styles.arrow}>
        <Text style={{ color: finish.galleryInk, opacity: index === last ? 0.3 : 1, fontSize: 23 }}>›</Text>
      </Pressable>
    </View>
  </LinearGradient>;
}

const styles = StyleSheet.create({
  gallery: { flex: 1 },
  stage: { flex: 1, overflow: 'hidden' },
  deck: { justifyContent: 'center', alignItems: 'center' },
  sleeve: { position: 'absolute', boxShadow: '0px 4px 6px #00000045' },
  caption: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 5, paddingBottom: 5 },
  title: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 16, fontWeight: '700' },
  arrow: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
});
