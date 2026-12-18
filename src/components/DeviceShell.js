import { Image, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function deviceLayout(width, height) {
  const faceWidth = Math.min(width, 560);
  const wheelSize = Math.round(Math.min(faceWidth * 0.72, height * 0.44));
  // Reserve the control stack on shorter displays, leaving room for the
  // unchanged wheel, brand and gap even on unusually short viewports.
  const screenTarget = Math.max(height * 0.39, Math.min(284, height - wheelSize - 42));
  return {
    screenWidth: Math.round(faceWidth * 0.89),
    screenHeight: Math.round(Math.min(screenTarget, faceWidth * 0.91)),
    wheelSize,
  };
}

export function Brushing({ width, height }) {
  return <Image accessible={false} pointerEvents="none" source={require('../../assets/materials/satin.png')}
    resizeMode="repeat" style={[StyleSheet.absoluteFill, { width, height }]} />;
}

export default function DeviceShell({ finish, renderScreen, renderWheel, touchscreen = true }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const usableHeight = window.height - insets.top - insets.bottom;
  const { screenWidth, screenHeight, wheelSize } = deviceLayout(window.width - insets.left - insets.right, usableHeight);
  return (
    <LinearGradient colors={finish.shell} locations={[0, 0.17, 0.47, 0.74, 1]}
      start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.83 }} style={styles.shell}>
      <StatusBar hidden />
      <Brushing width={window.width} height={window.height} />
      <View pointerEvents="none" style={[styles.edge, { borderColor: finish.edge }]} />
      <View style={[styles.safe, { marginTop: insets.top, marginBottom: insets.bottom,
        marginLeft: insets.left, marginRight: insets.right }]}>
        <View style={styles.brandPlate}>
          <Text style={[styles.brand, { color: finish.etch }]} accessibilityLabel="Rewind">REWIND</Text>
        </View>
        <LinearGradient colors={finish.rim} style={[styles.lip, { width: screenWidth, height: screenHeight }]}>
          <LinearGradient colors={finish.bezel} style={styles.bezel}>
            <View testID="display-glass" pointerEvents={touchscreen ? 'auto' : 'none'} style={[styles.glass, { backgroundColor: finish.paper }]}>
              {renderScreen(screenWidth - 18, screenHeight - 18)}
              <LinearGradient pointerEvents="none" colors={['#0c162525', '#0c162500']} style={styles.shade} />
            </View>
          </LinearGradient>
        </LinearGradient>
        <View style={styles.controls}>{renderWheel(wheelSize)}</View>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
  safe: { flex: 1, alignItems: 'center' },
  edge: { ...StyleSheet.absoluteFill, borderWidth: 1.5, borderRadius: 5 },
  brandPlate: { flexGrow: 0.16, flexBasis: 24, alignItems: 'center', justifyContent: 'center' },
  brand: { fontSize: 11, fontWeight: '800', letterSpacing: 4, textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1, textShadowColor: '#ffffff60' },
  lip: { padding: 2, borderRadius: 13 },
  bezel: { flex: 1, padding: 6, borderRadius: 11 },
  shade: { position: 'absolute', top: 0, left: 0, right: 0, height: 5 },
  glass: { flex: 1, borderRadius: 5, borderWidth: 1, borderColor: '#151b1cb0', overflow: 'hidden' },
  controls: { flexGrow: 0.84, alignItems: 'center', justifyContent: 'center' },
});
