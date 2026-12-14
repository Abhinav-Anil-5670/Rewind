import { memo, useCallback, useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { getNetworkStateAsync } from 'expo-network';
import { readEmbedded } from '../library/files';
import { loadLyrics } from '../lyrics/service';
import { adjustmentSteps } from '../audio/clicks';
import { activeLine } from '../lyrics/timing';
import { Timeline } from './NowPlaying';

const messages = {
  loading: 'Loading lyrics...', offline: 'No internet access', missing: 'Synchronized lyrics not found',
  error: 'Something went wrong', instrumental: 'This track is instrumental',
};

// Keep layout measurements local. Playback ticks between boundaries never rebuild rows.
const Lines = memo(function Lines({ cues, index, finish, reduced }) {
  const scroll = useRef(null);
  const touching = useRef(false);
  const positions = useRef(new Map());
  const [height, setHeight] = useState(0);
  const target = Math.max(index, 0);
  const start = Math.max(0, Math.floor(target / 64) * 64 - 16);
  const center = useCallback(() => {
    const row = positions.current.get(target);
    if (touching.current || !height || !row) return;
    scroll.current?.scrollTo({ y: Math.max(0, row.y - Math.max(0, height - row.height) / 2), animated: !reduced });
  }, [target, height, reduced]);
  useEffect(center, [center, start]);
  return <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
    ref={scroll} style={{ flex: 1 }}
    onScrollBeginDrag={() => { touching.current = true; }}
    onScrollEndDrag={() => { touching.current = false; }}
    onMomentumScrollBegin={() => { touching.current = true; }}
    onMomentumScrollEnd={() => { touching.current = false; }}
    onLayout={e => setHeight(e.nativeEvent.layout.height)}
    contentContainerStyle={{ paddingVertical: height / 2, paddingHorizontal: 5 }}>
    {cues.slice(start, start + 100).map((cue, i) => {
      const number = start + i;
      const active = number === index;
      return <Text key={number} accessibilityState={{ selected: active }}
        onLayout={e => {
          positions.current.set(number, e.nativeEvent.layout);
          if (number === target) center();
        }}
        style={{ fontSize: 18, lineHeight: 24, paddingVertical: 4, fontWeight: active ? '800' : '500',
          color: active ? finish.ink : finish.muted, opacity: Math.abs(number - index) > 1 ? 0.63 : 1 }}>
        {cue.text || '♪'}
      </Text>;
    })}
  </ScrollView>;
});

function Synced({ engine, cues, advance, finish, reduced }) {
  const index = useSyncExternalStore(engine.subscribeClock, () => activeLine(cues, engine.getClock().position, advance));
  return <Lines {...{ cues, index, finish, reduced }} />;
}

export default function Lyrics({ track, engine, db, finish, reduced, actionRef }) {
  const duration = useSyncExternalStore(engine.subscribeClock,
    () => Math.round(engine.getClock().duration || track.duration || 0));
  return <LyricsPanel key={duration} {...{ duration, track, engine, db, finish, reduced, actionRef }} />;
}

function LyricsPanel({ duration, track, engine, db, finish, reduced, actionRef }) {
  const [tuning, setTuning] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState({ status: 'loading' });
  const { status, cues, advance } = result;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    loadLyrics({ refresh: attempt > 0, db, track, duration, signal, network: getNetworkStateAsync, readFile: readEmbedded })
      .then(value => { if (!signal.aborted && value) setResult(value); })
      .catch(() => { if (!signal.aborted) setResult({ status: 'error' }); });
    return () => controller.abort();
  }, [db, track, duration, attempt]);

  function adjust(delta) {
    setResult(previous => ({ ...previous, edited: true,
      advance: Math.min(5000, Math.max(-5000, previous.advance + delta)) }));
  }
  useEffect(() => {
    if (!result.edited) return;
    let live = true;
    db.advanceLyrics(track.id, advance, result.source).then(() => { if (live) setSaveFailed(false); })
      .catch(() => { if (live) setSaveFailed(true); });
    return () => { live = false; };
  }, [result.edited, result.source, advance, db, track.id]);

  function refresh() {
    setTuning(false);
    setResult({ status: 'loading' });
    retry(n => n + 1);
  }
  function action() {
    if (status === 'ready') {
      setTuning(value => !value);
    } else if (status !== 'loading' && status !== 'instrumental') {
      refresh();
    }
  }
  useImperativeHandle(actionRef, () => ({
    select: action,
    turn: steps => {
      if (!tuning || status !== 'ready') return false;
      const count = adjustmentSteps(advance, steps, 100, -5000, 5000);
      if (count) adjust(steps * 100);
      return count;
    },
  }));
  return <View style={{ flex: 1, paddingHorizontal: 11 }}>
    {status === 'ready' ? <>
      <Synced {...{ engine, cues, advance, finish, reduced }} />
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: finish.rule }}>
        {!tuning && result.source === 'embedded' && <TimingButton label="Retry" finish={finish} press={refresh} />}
        {tuning && <TimingButton label="Later" finish={finish} press={() => adjust(-100)} />}
        <Pressable accessibilityRole="button" accessibilityLabel={tuning ? 'Finish timing' : 'Adjust lyrics timing'}
          accessibilityValue={{ text: advance + ' milliseconds' }} onPress={action}
          style={{ flex: 1, minHeight: 32, justifyContent: 'center' }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: finish.ink, textAlign: 'center' }}>
            {saveFailed ? 'Unsaved' : tuning ? 'Done' : 'Timing'} · {advance > 0 ? '+' : ''}{advance} ms
          </Text>
        </Pressable>
        {tuning && <TimingButton label="Earlier" finish={finish} press={() => adjust(100)} />}
      </View>
    </> : <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Text accessibilityLiveRegion="polite" style={{ color: finish.ink, textAlign: 'center' }}>{messages[status]}</Text>
      {['error', 'offline', 'missing'].includes(status) &&
        <Pressable accessibilityRole="button" onPress={action} style={{ padding: 14 }}>
          <Text style={{ color: finish.ink, fontWeight: '700' }}>Retry</Text>
        </Pressable>}
    </ScrollView>}
    <Timeline engine={engine} finish={finish} />
  </View>;
}

function TimingButton({ label, finish, press }) {
  return <Pressable accessibilityRole="button" onPress={press}
    style={{ minWidth: 50, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ color: finish.ink, fontSize: 13 }}>{label}</Text>
  </Pressable>;
}
