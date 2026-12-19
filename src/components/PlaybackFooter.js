import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

export function FooterButton({ finish, label, onPress, accessibilityLabel, accessibilityHint, plain, timing }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || label}
    accessibilityHint={accessibilityHint} onPress={onPress} hitSlop={3}
    style={({ pressed }) => [styles.button, timing && styles.timing, { opacity: pressed ? 0.64 : 1 }]}>
    {({ pressed }) => <LinearGradient colors={plain ? [finish.paper, finish.paper] :
      pressed ? finish.header : [finish.header[1], finish.header[0]]}
      style={[styles.face, timing && styles.timingFace, { borderColor: plain ? finish.paper : finish.rule }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.35}
        style={[{ fontSize: 13, fontWeight: '600', color: finish.ink }, timing && styles.centered]}>{label}</Text>
    </LinearGradient>}
  </Pressable>;
}

// Equal side columns keep the timing control centered through all sign and width changes.
export function TimingDirection({ label, finish, direction, reduced, onPress }) {
  const selected = direction > 0;
  const [opacity] = useState(() => new Animated.Value(selected ? 1 : 0));
  useEffect(() => {
    const fade = Animated.timing(opacity, { toValue: selected ? 1 : 0, duration: reduced ? 0 : 130,
      useNativeDriver: true, isInteraction: false });
    fade.start();
    return () => fade.stop();
  }, [selected, reduced, opacity]);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }}
    onPress={onPress} style={({ pressed }) => [styles.side, label === 'Later' ? styles.left : styles.right, { opacity: pressed ? 0.65 : 1 }]}>
    <View style={styles.direction}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill,
        { opacity, borderRadius: 3, backgroundColor: finish.timingTint }]} />
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.35}
        style={{ fontSize: 13, fontWeight: selected ? '700' : '500',
          color: selected ? finish.timingInk : direction < 0 ? finish.muted : finish.ink }}>{label}</Text>
    </View>
  </Pressable>;
}

export default function PlaybackFooter({ finish, hint, children }) {
  return <View style={styles.footer}>
    {children && <View style={styles.actions}>{children}</View>}
    <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}
      style={[styles.hint, { color: finish.muted }]}>{hint}</Text>
  </View>;
}

const styles = StyleSheet.create({
  left: { left: 0 },
  right: { right: 0 },
  side: { position: 'absolute', width: '25%', height: 29, alignItems: 'center', justifyContent: 'center' },
  direction: { maxWidth: '100%', paddingHorizontal: 5, paddingVertical: 1 },
  timing: { maxWidth: '50%' },
  timingFace: { paddingHorizontal: 6, alignItems: 'center' },
  centered: { textAlign: 'center' },
  footer: { height: 46, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%' },
  button: { flexShrink: 1, justifyContent: 'center', height: 29 },
  face: { minHeight: 24, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderRadius: 4 },
  hint: { fontWeight: '500', textAlign: 'center', fontSize: 11 },
});
