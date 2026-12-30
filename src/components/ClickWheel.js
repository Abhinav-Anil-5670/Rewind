import { beginDirection, moveDirection } from '../gestures/directions';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { beginWheel, moveWheel, releaseWheel } from '../gestures/wheel';
import { Brushing } from './DeviceShell';

function Triangle({ ink }) {
  return <View style={[styles.triangle, { borderLeftColor: ink }]} />;
}

function Transport({ kind, ink }) {
  const bar = <View style={[styles.bar, { backgroundColor: ink }]} />;
  return <View style={[styles.symbol, kind === 'previous' && styles.reverse]}>
    <Triangle ink={ink} />
    {kind === 'play' ? <View style={styles.pause}>{bar}{bar}</View> : <><Triangle ink={ink} />{bar}</>}
  </View>;
}

export default function ClickWheel({ diameter, finish, steering, onStep, onKey, canSelect, hasQueue, canHold, holdLabel = 'Track options', centerLabel = 'Select highlighted item' }) {
  const session = useRef(null);
  const timer = useRef(null);
  const [pressed, setPressed] = useState(null);
  useEffect(() => () => {
    clearTimeout(timer.current);
    session.current = null;
  }, [diameter, steering]);
  function clear() {
    clearTimeout(timer.current);
    session.current = null;
    setPressed(null);
  }

  const pan = usePanGesture({
    disableReanimated: true, minDistance: 0, maxPointers: 1,
    onTouchesDown(event) {
      clear();
      if (event.numberOfTouches !== 1 || !event.changedTouches.length) return;
      const { x, y } = event.changedTouches[0];
      const pad = steering && beginDirection(x, y, diameter, onKey);
      const touch = pad || beginWheel(x, y, diameter);
      session.current = touch;
      setPressed(touch.key);
      if (touch.key === 'menu' || (touch.key === 'select' && canHold)) {
        timer.current = setTimeout(() => {
          if (session.current === touch && !touch.dragged && (!pad || pad.pending)) {
            session.current = null;
            setPressed(null);
            onKey(touch.key === 'menu' ? 'home' : 'options');
          }
        }, 580);
      }
    },
    onTouchesMove(event) {
      const touch = session.current;
      if (!touch) return;
      if (event.numberOfTouches !== 1 || !event.changedTouches.length) return clear();
      const { x, y } = event.changedTouches[0];
      if (steering && touch.pending !== undefined) {
        const last = touch.key;
        moveDirection(touch, x, y, onKey);
        if (!touch.pending) clearTimeout(timer.current);
        if (last !== touch.key) setPressed(touch.key);
        return;
      }
      const steps = moveWheel(touch, x, y);
      if (touch.dragged) {
        clearTimeout(timer.current);
        setPressed(null);
      }
      if (steps) onStep(steps);
    },
    onTouchesUp(event) {
      if (session.current && event.changedTouches.length) {
        const { x, y } = event.changedTouches[0];
        if (steering && session.current.pending !== undefined) {
          moveDirection(session.current, x, y, onKey, true);
        } else {
          const key = releaseWheel(session.current, x, y);
          if (key) onKey(key);
        }
      }
      clear();
    },
    onTouchesCancel: clear,
    onFinalize(event) { if (event.canceled) clear(); },
  });

  const hub = diameter * 0.37;
  const pos = (fraction, size) => diameter * fraction - size / 2;
  return <View style={{ width: diameter, height: diameter }}>
    <GestureDetector gesture={pan}>
      <View style={styles.full} collapsable={false}>
        <LinearGradient colors={finish.rim} style={[styles.outer, { borderRadius: diameter / 2 }]}>
          <LinearGradient colors={finish.wheel} style={[styles.ring, { borderRadius: diameter / 2 }]} />
        </LinearGradient>
        {['menu', 'previous', 'next', 'play'].map((key, index) => {
          const [x, y] = [[0.5, 0.16], [0.15, 0.5], [0.85, 0.5], [0.5, 0.84]][index];
          const width = key === 'menu' ? 64 : 44;
          return <View key={key} accessible accessibilityRole="button"
            accessibilityLabel={steering ? ['Up', 'Left', 'Right', 'Down'][index] :
              ['Menu', 'Previous track', 'Next track', 'Play or pause'][index]}
            accessibilityState={{ disabled: !steering && key !== 'menu' && !hasQueue }}
            accessibilityActions={key === 'menu' ? [{ name: 'activate' }, { name: 'longpress', label: steering ? 'Pause Snake' : 'Home' }] : [{ name: 'activate' }]}
            onAccessibilityAction={({ nativeEvent }) => onKey(nativeEvent.actionName === 'longpress' ? 'home' : key)}
            style={[styles.mark, { width, left: pos(x, width), top: pos(y, 44), opacity: pressed === key ? 0.55 : 1 }]}>
            {steering ? <View style={{ transform: [{ rotate: [0, -90, 90, 180][index] + 'deg' }] }}>
              <View style={[styles.arrow, { borderColor: finish.key }]} />
              <View style={[styles.stem, { backgroundColor: finish.key }]} />
            </View> : key === 'menu' ? <Text style={[styles.menu, { color: finish.key }]}>MENU</Text>
              : <Transport kind={key} ink={finish.key} />}
          </View>;
        })}
        <LinearGradient accessible accessibilityRole="button" accessibilityLabel={centerLabel}
          accessibilityState={{ disabled: !canSelect }} accessibilityActions={canHold ? [{ name: 'activate' }, { name: 'longpress', label: holdLabel }] : [{ name: 'activate' }]}
          onAccessibilityAction={({ nativeEvent }) => onKey(nativeEvent.actionName === 'longpress' ? 'options' : 'select')} colors={pressed === 'select' ? [...finish.center].reverse() : finish.center}
          start={{ x: 0, y: 0 }} end={{ x: 0.85, y: 1 }}
          style={[styles.hub, { left: pos(0.5, hub), top: pos(0.5, hub), width: hub, height: hub,
            borderRadius: hub / 2, borderColor: finish.edge }]}>
          <Brushing width={hub} height={hub} />
        </LinearGradient>
      </View>
    </GestureDetector>
  </View>;
}

const styles = StyleSheet.create({
  full: { flex: 1 },
  outer: { ...StyleSheet.absoluteFill, padding: 2 },
  ring: { flex: 1, boxShadow: 'inset 0 2px 4px #11191c18', borderWidth: StyleSheet.hairlineWidth, borderColor: '#ffffff58' },
  arrow: { width: 12, height: 12, borderTopWidth: 2.5, borderLeftWidth: 2.5, transform: [{ rotate: '45deg' }] },
  stem: { alignSelf: 'center', width: 2.5, height: 16, marginTop: -12, borderRadius: 1 },
  mark: { position: 'absolute', height: 44, alignItems: 'center', justifyContent: 'center' },
  menu: { fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  symbol: { flexDirection: 'row', alignItems: 'center' },
  reverse: { transform: [{ rotate: '180deg' }] },
  bar: { height: 11, width: 3, borderRadius: 0.5 },
  pause: { marginLeft: 3, flexDirection: 'row', gap: 2 },
  triangle: { width: 0, height: 0, borderLeftWidth: 8, borderTopWidth: 5.5, borderBottomWidth: 5.5,
    borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  hub: { position: 'absolute', boxShadow: '0 1px 2px #141e2033', borderWidth: 1, overflow: 'hidden' },
});
