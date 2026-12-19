import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

export function FooterButton({ finish, label, onPress, accessibilityLabel, accessibilityHint, plain }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || label}
    accessibilityHint={accessibilityHint} onPress={onPress} hitSlop={3}
    style={({ pressed }) => [styles.button, { opacity: pressed ? 0.64 : 1 }]}>
    {({ pressed }) => <LinearGradient colors={plain ? [finish.paper, finish.paper] :
      pressed ? finish.header : [finish.header[1], finish.header[0]]}
      style={[styles.face, { borderColor: plain ? finish.paper : finish.rule }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.35}
        style={{ fontSize: 13, fontWeight: '600', color: finish.ink }}>{label}</Text>
    </LinearGradient>}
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
  footer: { height: 46, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%' },
  button: { flexShrink: 1, justifyContent: 'center', height: 29 },
  face: { minHeight: 24, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderRadius: 4 },
  hint: { fontWeight: '500', textAlign: 'center', fontSize: 11 },
});
