import { Fragment, memo, useLayoutEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import { motionPaths, position } from './motion';
import { cols, interval } from './snake';

function Eyes({ cell, direction, paper }) {
  return <View style={{ flex: 1, transform: [{ rotate: direction * 90 + 'deg' }] }}>
    {[0.17, 0.62].map(x => <View key={x} style={{ position: 'absolute', left: cell * x, top: cell * 0.17,
      width: cell * 0.16, height: cell * 0.23, backgroundColor: paper }} />)}
  </View>;
}

const Segment = memo(function Segment({ index, paths, clock, copy, cell, lcd, direction }) {
  const move = useAnimatedStyle(() => {
    const path = paths.value[index];
    if (!path || (copy && !path.wrapX && !path.wrapY)) return { transform: [{ translateX: -cell }, { translateY: -cell }] };
    const point = position(path, clock.value, copy);
    return { transform: [{ translateX: point.x * cell }, { translateY: point.y * cell }] };
  });
  return <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: cell, height: cell,
    backgroundColor: index ? lcd.body : lcd.ink, borderRadius: index ? 1 : 2, zIndex: index ? 0 : 1 }, move]}>
    {!index && <Eyes cell={cell} direction={direction} paper={lcd.paper} />}
  </Animated.View>;
});

function glide(paths, clock, next, duration) {
  'worklet';
  cancelAnimation(clock);
  paths.value = next;
  clock.value = 0;
  clock.value = withTiming(1, { duration, easing: Easing.linear });
}

// Stable segment identities, one shared UI clock, no per-frame React state.
// The first paint after start or resume is exactly the committed board.
function SmoothBody({ game, cell, lcd }) {
  const before = useRef(game.body);
  const paths = useSharedValue(motionPaths(game.body, game.body));
  const clock = useSharedValue(1);
  const duration = interval(game);
  useLayoutEffect(() => {
    if (before.current === game.body) return;
    const next = motionPaths(before.current, game.body);
    before.current = game.body;
    scheduleOnUI(glide, paths, clock, next, duration);
  }, [game.body, duration, clock, paths]);
  useLayoutEffect(() => () => cancelAnimation(clock), [clock]);
  return game.body.map((_, index) => {
    const props = { index, paths, clock, cell, lcd, direction: index ? 0 : game.direction };
    return <Fragment key={index}>
      <Segment {...props} />
      {game.mode === 'Wrap' && <Segment {...props} copy />}
    </Fragment>;
  });
}

export default function SnakeBody({ game, cell, lcd, smooth }) {
  if (smooth && game.phase === 'playing') return <SmoothBody {...{ game, cell, lcd }} />;
  return game.body.map((id, index) => {
    const inset = index ? 1 : 0.5;
    return <View key={index} style={{ position: 'absolute', left: id % cols * cell + inset,
      top: Math.floor(id / cols) * cell + inset, width: cell - 2 * inset, height: cell - 2 * inset,
      borderRadius: index ? 1.5 : 2, backgroundColor: index ? lcd.body : lcd.ink }}>
      {!index && <Eyes cell={cell} direction={game.direction} paper={lcd.paper} />}
    </View>;
  });
}
