import { useEffect, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { getNetworkStateAsync } from 'expo-network';
import { readEmbedded } from '../library/files';
import { loadLyrics } from '../lyrics/service';
import { adjustmentSteps } from '../audio/clicks';
import LyricLines from './LyricLines';
import { activeLine, cuePosition } from '../lyrics/timing';
import { Timeline } from './NowPlaying';

export default function Lyrics({ track, engine, db, finish, reduced, actionRef }) {
  const duration = useSyncExternalStore(engine.subscribeClock,
    () => Math.round(engine.getClock().duration || track.duration || 0));
  return <LyricsPanel key={JSON.stringify([track.id, track.title, track.artist, track.album])} {...{ duration, track, engine, db, finish, reduced, actionRef }} />;
}

function LyricsPanel({ duration, track, engine, db, finish, reduced, actionRef }) {
  const [mode, setMode] = useState('follow');
  const [line, setLine] = useState(0);
  const tuning = mode === 'timing';
  const browsing = mode === 'browse';
  const retrying = useRef(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState({ status: 'loading' });
  const { status, cues, advance } = result;
  const lines = useMemo(() => cues?.flatMap((cue, i) => cue.text ? [i] : []) ?? [], [cues]);
  const unavailable = ['error', 'offline', 'missing', 'limited'].includes(status);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    loadLyrics({ refresh: attempt > 0, db, track, duration, signal, network: getNetworkStateAsync, readFile: readEmbedded })
      .catch(error => ({ status: error?.status === 429 ? 'limited' : 'error' }))
      .then(value => {
        if (signal.aborted || !value) return;
        retrying.current = false;
        // Same recording refreshed in the background. Keep usable cues and
        // any timing changes made while the request was in flight.
        setResult(previous => {
          if (previous.status !== 'ready') return value;
          if (value.status !== 'ready') return previous;
          return value.source === previous.source ? { ...value, advance: previous.advance } : value;
        });
      });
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

  const cursor = browsing ? lines[Math.min(line, lines.length - 1)] : null;
  function follow() { setMode('follow'); }
  function seek(cue) {
    if (engine.getState().current !== track.id) return;
    const position = cuePosition(cue, advance, engine.getClock().duration);
    if (position === null) return;
    follow();
    engine.seek(position);
  }
  function browse() {
    if (!lines.length) return;
    const current = activeLine(cues, engine.getClock().position, advance);
    const start = lines.findIndex(i => i >= current);
    setLine(start < 0 ? lines.length - 1 : start);
    setMode('browse');
  }
  function action() {
    if (browsing) return seek(cues[cursor]);
    if (tuning || mode === 'manual') return follow();
    if (status === 'ready') return setMode('timing');
    if (unavailable && !retrying.current) {
      retrying.current = true;
      setResult({ status: 'loading' });
      retry(n => n + 1);
    }
  }
  useImperativeHandle(actionRef, () => ({
    select: action,
    browse,
    cancel() {
      if (mode === 'follow') return false;
      follow();
      return true;
    },
    turn: steps => {
      if (browsing) {
        const next = Math.max(0, Math.min(lines.length - 1, line + steps));
        setLine(next);
        return Math.abs(next - line);
      }
      if (mode === 'manual') follow();
      if (!tuning || status !== 'ready') return false;
      const count = adjustmentSteps(advance, steps, 100, -5000, 5000);
      if (count) adjust(steps * 100);
      return count;
    },
  }));
  return <View style={{ flex: 1, paddingHorizontal: 11 }}>
    {status === 'ready' ? <>
      <LyricLines {...{ engine, cues, advance, finish, reduced, cursor, seek }}
        manual={mode === 'manual'} onDrag={() => setMode('manual')} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-around', minHeight: 32, borderTopWidth: 1, borderColor: finish.rule }}>
        {mode === 'follow' && <TimingButton label="Hold center · Browse" finish={finish} press={browse} />}
        {(browsing || mode === 'manual') && <TimingButton label="Live" finish={finish} press={follow} />}
        {tuning && <TimingButton label="Later" finish={finish} press={() => adjust(-100)} />}
        {browsing ? <TimingButton label="Seek here" finish={finish} press={action} /> :
          <Pressable accessibilityRole="button" accessibilityLabel={tuning ? 'Finish timing' : 'Adjust lyrics timing'}
          accessibilityValue={{ text: advance + ' milliseconds' }} onPress={() => setMode(tuning ? 'follow' : 'timing')}
          style={{ flex: 1, minHeight: 32, justifyContent: 'center' }}>
          <Text style={{ fontSize: 12, fontWeight: '600', color: finish.ink, textAlign: 'center' }}>
            {saveFailed ? 'Unsaved' : tuning ? 'Done' : 'Timing'} · {advance > 0 ? '+' : ''}{advance} ms
          </Text>
        </Pressable>}
        {tuning && <TimingButton label="Earlier" finish={finish} press={() => adjust(100)} />}
      </View>
    </> : <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Text accessibilityLiveRegion="polite" style={{ color: finish.ink, textAlign: 'center' }}>{status === 'loading' ? 'Loading lyrics...' : status === 'instrumental' ? 'This track is instrumental' : "Couldn't get lyrics"}</Text>
      {unavailable &&
        <Pressable accessibilityRole="button" onPress={action} style={{ padding: 14 }}>
          <Text style={{ color: finish.ink, fontWeight: '700' }}>Retry</Text>
        </Pressable>}
    </ScrollView>}
    <Timeline engine={engine} finish={finish} />
  </View>;
}

function TimingButton({ label, finish, press }) {
  return <Pressable accessibilityRole="button" onPress={press}
    style={{ minWidth: 50, minHeight: 32, flexShrink: 1, alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ color: finish.ink, fontSize: 13 }}>{label}</Text>
  </Pressable>;
}
