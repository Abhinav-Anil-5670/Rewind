import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { cols, rows, level, swipeDirection } from './snake';

const Grid = memo(function Grid({ cell, color }) {
  return <>
    {Array.from({ length: cols - 1 }, (_, i) =>
      <View key={'x' + i} style={[styles.line, { backgroundColor: color, left: (i + 1) * cell, width: StyleSheet.hairlineWidth }]} />)}
    {Array.from({ length: rows - 1 }, (_, i) =>
      <View key={'y' + i} style={[styles.line, { backgroundColor: color, top: (i + 1) * cell, height: StyleSheet.hairlineWidth }]} />)}
  </>;
});

function Readout({ children, color, size, label }) {
  return <Text accessibilityLabel={label} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.25}
    style={[styles.digits, { color, fontSize: size }]}>{children}</Text>;
}

export default function SnakeBoard({ game, best, lcd, width, height, touchscreen, turn, pause }) {
  const { paper, ink, body, grid, fruit } = lcd;
  const ready = game.phase === 'ready';
  const cell = Math.floor(Math.min((width - 16) / cols, (height - 66) / rows) * 2) / 2;
  const tile = (id, inset = 1) => ({
    position: 'absolute', left: id % cols * cell + inset, top: Math.floor(id / cols) * cell + inset,
    width: cell - inset * 2, height: cell - inset * 2,
  });
  const swipe = usePanGesture({
    enabled: touchscreen && !ready, disableReanimated: true, maxPointers: 1, minDistance: 12,
    onDeactivate(e) {
      if (e.canceled) return;
      const direction = swipeDirection(e.translationX, e.translationY);
      if (direction !== null) turn(direction);
    },
  });
  return <GestureDetector gesture={swipe}>
    <View testID="snake-board" collapsable={false} style={[styles.lcd, { backgroundColor: paper }]}>
      <View style={styles.strip}>
        <Readout color={ink} size={15}>SNAKE</Readout>
        <Readout color={ink} size={13}>SCORE {game.score}</Readout>
        <Readout color={ink} size={13}>BEST {best}</Readout>
      </View>
      <View style={{ borderWidth: 2, borderColor: ink, padding: 1 }}>
        <View style={{ width: cols * cell, height: rows * cell, overflow: 'hidden' }}>
          <Grid cell={cell} color={grid} />
          {game.body.map((id, i) => i ? <View key={id} style={[tile(id), { backgroundColor: body, borderRadius: 1.5 }]} /> :
            <View key={id} style={[tile(id, 0.5), { backgroundColor: ink, borderRadius: 2,
              transform: [{ rotate: game.direction * 90 + 'deg' }] }]}>
              {[0.17, 0.62].map(x => <View key={x} style={{ position: 'absolute', left: cell * x, top: cell * 0.17,
                width: cell * 0.16, height: cell * 0.23, backgroundColor: paper }} />)}
            </View>)}
          <View style={tile(game.food, 0)}>
            <View style={{ position: 'absolute', backgroundColor: fruit, left: '48%', width: '26%', height: '23%' }} />
            <View style={{ position: 'absolute', backgroundColor: fruit, top: '21%', left: '7%', width: '86%',
              height: '74%', borderRadius: cell / 3 }}>
              <View style={{ position: 'absolute', left: '20%', top: '18%', width: '20%', height: '27%', backgroundColor: paper }} />
            </View>
          </View>
        </View>
      </View>
      <View style={styles.strip}>
        <Readout color={ink} size={12}>{ready ? 'READY' : game.mode.toUpperCase() + ' · ' + game.difficulty.toUpperCase()}</Readout>
        {ready ? <Readout color={ink} size={12}>Press center to start</Readout> :
          !touchscreen ? <Readout color={ink} size={12}>Center Ⅱ</Readout> :
          <Text accessibilityRole="button" maxFontSizeMultiplier={1.2} onPress={pause}
            style={[styles.digits, { color: ink, fontSize: 12 }]}>Ⅱ Pause</Text>}
        <Readout color={ink} size={12} label={'Level ' + level(game)}>L{level(game)}</Readout>
      </View>
    </View>
  </GestureDetector>;
}

const styles = StyleSheet.create({
  lcd: { flex: 1, alignItems: 'center', justifyContent: 'space-evenly' },
  strip: { width: '100%', paddingHorizontal: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 5 },
  digits: { fontVariant: ['tabular-nums'], fontWeight: '800', letterSpacing: 0.3, flexShrink: 1 },
  line: { position: 'absolute', top: 0, left: 0, height: '100%', width: '100%' },
});
