import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FlatList, Pressable, Text } from 'react-native';
import { activeLine } from '../lyrics/timing';

export default function LyricLines({ engine, cues, advance, cursor, manual, onDrag, seek, finish, reduced }) {
  const index = useSyncExternalStore(engine.subscribeClock, () => activeLine(cues, engine.getClock().position, advance));
  const list = useRef(null);
  const motion = useRef(false);
  const ignoreTap = useRef(false);
  const pending = useRef(null);
  const [height, setHeight] = useState(0);
  const [paddedHeight, setPaddedHeight] = useState(0);
  const target = manual ? null : cursor ?? Math.max(index, 0);

  // A distant seek can land outside the measured window. Estimate once per
  // attempt, then center the measured multi-line row. Cancel on drag or change.
  useEffect(() => {
    // Initial row measurements precede the half-viewport padding. Scrolling
    // against those offsets can leave the paused cue behind the footer.
    if (target === null || !height || paddedHeight !== height) return;
    let retries = 0, timer;
    const center = () => {
      if (pending.current === retry) list.current?.scrollToIndex({
        index: target, viewPosition: 0.5, animated: !reduced && !retries,
      });
    };
    function retry({ averageItemLength }) {
      if (++retries > 4) return;
      list.current?.scrollToOffset({ offset: target * averageItemLength, animated: false });
      timer = setTimeout(center, 80);
    }
    pending.current = retry;
    center();
    return () => {
      pending.current = null;
      clearTimeout(timer);
    };
  }, [target, height, paddedHeight, reduced, cues]);

  return <FlatList testID="lyric-lines" ref={list} style={{ flex: 1 }}
    showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
    onLayout={e => setHeight(e.nativeEvent.layout.height)}
    onContentSizeChange={() => setPaddedHeight(height)}
    onScrollToIndexFailed={info => pending.current?.(info)}
    onTouchStart={() => { ignoreTap.current = motion.current; }}
    onScrollBeginDrag={() => {
      pending.current = null;
      ignoreTap.current = true;
      onDrag();
    }}
    onMomentumScrollBegin={() => { motion.current = true; }}
    onMomentumScrollEnd={() => { motion.current = false; }}
    contentContainerStyle={{ paddingVertical: height / 2, paddingHorizontal: 5 }}
    data={cues} keyExtractor={cue => String(cue.timeMs)}
    renderItem={({ item, index: i }) => {
      const active = i === index;
      const selected = cursor === i;
      return <Pressable accessibilityRole="button" disabled={!item.text}
        accessibilityLabel={item.text || 'Music'} accessibilityHint={selected ? 'Center to seek here' : 'Seek to this line'}
        onPress={() => { if (!ignoreTap.current && !motion.current) seek(item); }}
        style={{ borderLeftWidth: 3, borderColor: selected ? finish.active[0] : 'transparent',
          backgroundColor: selected ? finish.rule : 'transparent', paddingHorizontal: 4 }}>
        <Text accessibilityState={{ selected: active }}
          style={{ fontSize: 18, lineHeight: 24, paddingVertical: 4, fontWeight: active ? '800' : '500',
            color: active || selected ? finish.ink : finish.muted,
            opacity: !selected && Math.abs(i - index) > 1 ? 0.63 : 1 }}>
          {item.text || '♪'}
        </Text>
      </Pressable>;
    }} />;
}
