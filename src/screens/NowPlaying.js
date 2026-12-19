import { useState, useSyncExternalStore } from 'react';
import { Alert, useWindowDimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import PlaybackFooter, { FooterButton } from '../components/PlaybackFooter';
import Artwork from '../components/Artwork';
import { clamp, repeatLabels } from '../audio/queue';

function time(value) {
  const seconds = Math.floor(value);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function adjustment(event, apply) {
  const name = event.nativeEvent.actionName;
  if (name === 'increment') apply(1);
  if (name === 'decrement') apply(-1);
}

export function Timeline({ engine, finish, compact = false }) {
  const { position, duration } = useSyncExternalStore(engine.subscribeClock, engine.getClock);
  const [barWidth, setWidth] = useState(0);
  const progress = duration ? clamp(position / duration, 1) : 0;
  const secondary = { color: finish.muted, fontSize: 12 };
  return (
    <Pressable accessibilityRole="adjustable" accessibilityLabel="Seek in track"
      accessibilityValue={{ min: 0, max: Math.floor(duration), now: Math.floor(Math.min(position, duration)) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityState={{ disabled: !duration }} disabled={!duration}
      onAccessibilityAction={event => adjustment(event, steps => engine.seek(engine.getClock().position + steps * 5))}
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
      onPress={e => { if (barWidth && duration) engine.seek(duration * e.nativeEvent.locationX / barWidth); }}
      style={[styles.seek, compact && { minHeight: 36 }]}>
      <View pointerEvents="none" style={[styles.track, { backgroundColor: finish.rule }]}>
        <LinearGradient colors={finish.active} style={{ width: (progress * 100) + '%', height: '100%' }} />
      </View>
      <View pointerEvents="none" style={styles.times}>
        <Text maxFontSizeMultiplier={1.35} style={secondary}>{time(position)}</Text>
        <Text maxFontSizeMultiplier={1.35} style={secondary}>{duration ? '−' + time(Math.max(0, duration - position)) : '—'}</Text>
      </View>
    </Pressable>
  );
}

export default function NowPlaying({ engine, playback, track, finish, retro, width, height, seekMode, onMode, options, showLyrics, touchscreen = true }) {
  const { volume, error, loading, playing, ended, order, repeat, shuffled } = playback;
  const { fontScale } = useWindowDimensions();
  const compact = height < 290;
  const small = height < 275;
  const controlStyle = [styles.control, { minHeight: small ? 34 : 40 }];
  // Reserve the same footer in both modes. A long title uses a second line only when it fits.
  const space = height - 45 - 46 - (small ? 70 : 80) - (compact ? 4 : 12);
  const size = Math.max(40, Math.min(105, width * 0.29, space - (compact ? 7 : 0)));
  // Allow larger text up to the four-line metadata budget in the fixed LCD.
  const scale = Math.max(1, (space - (compact ? 5 : 10)) / (space < 84 ? 70 : 82));
  const secondary = { color: finish.muted, fontSize: space < 84 ? 11 : 12 };
  const status = loading ? 'Loading…' : ended ? 'Finished' : playing ? 'Playing' : 'Paused';
  const controls = [
    [shuffled ? 'Shuffle On' : 'Shuffle Off', () => engine.shuffle()],
    ['Repeat ' + repeatLabels[repeat], () => engine.repeat()],
  ];
  const adjust = steps => engine.volume(engine.getState().volume + steps * 0.05);
  function volumeOptions() {
    Alert.alert('Player volume ' + Math.round(volume * 100) + '%', 'Adjusts Rewind only.', [
      { text: 'Down 5%', onPress: () => adjust(-1) },
      { text: 'Up 5%', onPress: () => adjust(1) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  return <View style={styles.page}>
    <Pressable accessibilityRole="button" accessibilityLabel={[track.title, track.artist, track.album, error || status, 'Track options'].join(', ')}
      style={[styles.info, compact && { paddingVertical: 2 }]} onPress={options}>
      <Artwork album={track} retro={retro} size={size} />
      <View style={[styles.copy, compact && { gap: 0 }]}>
        <Text maxFontSizeMultiplier={scale} numberOfLines={space >= (error ? 135 : 110) * fontScale ? 2 : 1} style={[styles.title, { color: finish.ink, fontSize: space < 84 ? 15 : 17 }]}>{track.title}</Text>
        <Text maxFontSizeMultiplier={scale} numberOfLines={1} style={{ color: finish.ink, fontSize: 14 }}>{track.artist}</Text>
        <Text maxFontSizeMultiplier={scale} numberOfLines={1} style={secondary}>{track.album}</Text>
        <Text maxFontSizeMultiplier={scale} numberOfLines={error && space >= 112 * fontScale ? 2 : 1} style={secondary}>{error || status + '  ·  ' + (order.indexOf(track.id) + 1) + ' of ' + order.length}</Text>
      </View>
    </Pressable>
    <PlaybackFooter finish={finish} hint="Hold center for more options">
      {touchscreen && <FooterButton finish={finish} label="Show Lyrics" onPress={showLyrics}
        accessibilityHint="Or hold center and select Show Lyrics" />}
    </PlaybackFooter>
    <Timeline engine={engine} finish={finish} compact={small} />
    <View style={[styles.tools, { borderColor: finish.rule }]}>
      {controls.map(([label, press]) => <Pressable key={label} accessibilityRole="button" onPress={press} style={controlStyle}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: finish.ink, fontSize: 12, fontWeight: '600' }}>{label}</Text>
      </Pressable>)}
      <Pressable style={controlStyle} onPress={onMode} onLongPress={volumeOptions}
        accessibilityRole="adjustable" accessibilityLabel={'Player volume, wheel controls ' + (seekMode ? 'seek' : 'volume')}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(volume * 100) }}
        accessibilityHint="Tap to change wheel mode. Hold for volume buttons."
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={event => adjustment(event, adjust)}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: finish.ink, fontSize: 12, fontWeight: '600' }}>
          {seekMode ? 'Seek' : 'Vol ' + Math.round(volume * 100) + '%'}
        </Text>
      </Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 11, flex: 1 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, paddingVertical: 6 },
  copy: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: '700' },
  seek: { minHeight: 40, justifyContent: 'center', gap: 4 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  tools: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  control: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
});
