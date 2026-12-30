import { beforeEach, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import App from '../App';
import { useLibrary } from '../src/store/useLibrary';
import { DatabaseSync } from 'node:sqlite';
import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import { createAudioPlaylist, setAudioModeAsync } from 'expo-audio';
import { adapter } from './sqlite';
import { repository } from '../src/db/library';
import { activeLine } from '../src/lyrics/timing';
import { available } from '../src/library/files';
import { buildCatalog } from '../src/library/catalog';
import { Playback } from '../src/audio/engine';

// Contract tests inject native events and record commands. They cannot verify decoding or sound.
jest.mock('expo', () => ({ ...jest.requireActual('expo'), isRunningInExpoGo: jest.fn() }));
jest.mock('../src/store/useLibrary', () => ({ useLibrary: jest.fn() }));
jest.mock('expo-audio', () => ({
  createAudioPlaylist: jest.fn(), setAudioModeAsync: jest.fn(),
}));
jest.mock('../src/library/files', () => ({ available: jest.fn(() => true) }));

const ids = ['a', 'b'];
const catalog = buildCatalog(ids.map(id => ({ id, title: id, artist: 'Artist', album: 'Album', uri: 'file:///' + id })));

beforeEach(() => {
  jest.clearAllMocks();
  isRunningInExpoGo.mockReturnValue(true);
});

function setup(saved = {}, loaded = true) {
  const instances = [];
  createAudioPlaylist.mockImplementation(({ sources, loop }) => {
    const native = {
      sources, loop, snapshot: { isLoaded: loaded, duration: 100, currentTime: 0, playing: false },
      setActiveForLockScreen: jest.fn(), updateLockScreenMetadata: jest.fn(), clearLockScreenControls: jest.fn(),
      currentIndex: 0, trackCount: sources.length, play: jest.fn(), pause: jest.fn(),
      seekTo: jest.fn(async seconds => { native.snapshot.currentTime = seconds; }),
      release: jest.fn(), destroy: jest.fn(), remove: jest.fn(),
      skipTo: index => { native.currentIndex = index; },
      addListener: (_, callback) => { native.event = callback; return { remove: native.remove }; },
      get currentStatus() {
        return { ...native.snapshot, currentIndex: native.currentIndex };
      },
    };
    instances.push(native);
    return native;
  });
  const db = { save: jest.fn(async () => {}), listen: jest.fn(async () => {}),
    recordStart: jest.fn(async () => {}), recordPlay: jest.fn(async () => {}) };
  const engine = new Playback(db, catalog, saved, jest.fn());
  return { engine, instances, db };
}

test('pause before native play acknowledgement cancels the request', () => {
  const { engine, instances } = setup();
  engine.select(ids, 'a');
  const [list] = instances;
  engine.toggle();
  expect(list.play).toHaveBeenCalledTimes(1);
  expect(list.pause).toHaveBeenCalledTimes(1);
  engine.close();
});

test('cold restore never starts audio and a missing track does not turn skip into play', async () => {
  const { engine, instances } = setup({ original: ids, order: ids, current: 'b', position: 15 });
  await engine.start();
  expect(instances[0].seekTo).toHaveBeenCalledWith(15);
  expect(instances[0].play).not.toHaveBeenCalled();
  engine.close();
  available.mockReturnValueOnce(false);
  const retry = setup({ original: ids, current: 'a' });
  await retry.engine.start();
  expect(retry.engine.state.error).toMatch(/missing/);
  retry.engine.skip(1);
  expect(retry.instances[0].play).not.toHaveBeenCalled();
  retry.engine.close();
});

test('a ready paused item with an empty buffer does not time out after restore', async () => {
  jest.useFakeTimers();
  const { engine, instances } = setup({ original: ids, current: 'a' });
  try {
    await engine.start();
    const [list] = instances;
    list.event({ ...list.currentStatus, isBuffering: true });
    jest.advanceTimersByTime(13000);
    expect(engine.state).toMatchObject({ playing: false, loading: false, error: null });
    expect(list.play).not.toHaveBeenCalled();
  } finally {
    engine.close();
    jest.useRealTimers();
  }
});

test('a decoder failure at a track boundary never saves the previous position for the next song', async () => {
  const { engine, instances, db } = setup({ original: ids, current: 'a' });
  await engine.start();
  const [list] = instances;
  list.event({ ...list.currentStatus, currentTime: 85, playing: true });
  list.currentIndex = 1;
  list.event({ ...list.currentStatus, error: 'corrupt' });
  expect(db.save).toHaveBeenLastCalledWith('playback', expect.objectContaining({ current: 'b', position: 0 }));
  engine.close();
});

test('paused skips reuse the playlist and ignore a delayed event from the old index', async () => {
  const { engine, instances } = setup({ original: ids, current: 'a' });
  await engine.start();
  const [list] = instances;
  const stale = list.currentStatus;
  engine.skip(1);
  list.event(stale);
  expect(engine.state.current).toBe('b');
  expect(list.play).not.toHaveBeenCalled();
  expect(instances).toHaveLength(1);
  engine.close();
});

test('a track transition invalidates queued seeks and stale resume requests', async () => {
  const { engine, instances } = setup({ original: ids, current: 'a' });
  await engine.start();
  const [list] = instances;
  let finish;
  list.seekTo.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const request = engine.seek(14, true);
  engine.seek(23);
  list.currentIndex = 1;
  list.event(list.currentStatus);
  finish();
  await request;
  expect(list.seekTo).toHaveBeenCalledTimes(1);
  expect(list.play).not.toHaveBeenCalled();
  expect(engine.state.current).toBe('b');
  engine.close();
});

test('a native skip before the JS transition event cannot receive the old seek or resume', async () => {
  const { engine, instances } = setup({ original: ids, current: 'a' });
  try {
    await engine.start();
    const [list] = instances;
    let finish;
    list.seekTo.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const request = engine.seek(14, true);
    engine.seek(23);
    list.currentIndex = 1;
    finish();
    await request;
    expect(list.seekTo).toHaveBeenCalledTimes(1);
    expect(list.play).not.toHaveBeenCalled();
    expect(engine.state.current).toBe('b');
    expect(engine.clock.position).toBe(0);
  } finally { engine.close(); }
});

test('replaced and closed playlists dispose their subscription and ignore late events', () => {
  const { engine, instances } = setup({}, false);
  engine.select(ids, 'a');
  engine.select(ids, 'b');
  instances[0].event({ ...instances[0].currentStatus, error: 'late' });
  expect(engine.state.current).toBe('b');
  expect(engine.state.error).toBeNull();
  engine.close();
  engine.close();
  for (const native of instances) {
    for (const fn of [native.remove, native.destroy, native.release]) expect(fn).toHaveBeenCalledTimes(1);
  }
  engine.select(ids, 'a');
  expect(instances).toHaveLength(2);
});

test('a stalled load times out and the next play retries on a new instance', () => {
  jest.useFakeTimers();
  const { engine, instances } = setup({}, false);
  try {
    engine.select(ids, 'a');
    jest.advanceTimersByTime(12000);
    expect(engine.state.error).toMatch(/decode/);
    expect(instances[0].release).toHaveBeenCalledTimes(1);
    engine.toggle();
    expect(instances).toHaveLength(2);
    engine.close();
    expect(jest.getTimerCount()).toBe(0);
  } finally { jest.useRealTimers(); }
});

test('folder availability changes keep the logical queue and map native events to playable IDs', async () => {
  const { engine, instances } = setup({ original: ids, order: ids, current: 'b' });
  await engine.start();
  engine.setCatalog(buildCatalog([{ ...catalog.tracks[0], unavailable: 1 }, catalog.tracks[1]]));
  expect(engine.state.order).toEqual(ids);
  expect(instances.at(-1).trackCount).toBe(1);
  instances.at(-1).event({ ...instances.at(-1).currentStatus, currentTime: 4 });
  expect(engine.state.current).toBe('b');
  expect(engine.clock.position).toBe(4);
  engine.setCatalog(catalog);
  expect(instances.at(-1).trackCount).toBe(2);
  expect(instances.at(-1).seekTo).toHaveBeenCalledWith(4);
  expect(instances.at(-1).play).not.toHaveBeenCalled();
  engine.close();
});

test('Expo Go stays foreground-only without acquiring native media controls', async () => {
  const { engine, instances } = setup();
  await engine.start();
  engine.select(ids, 'a');
  const [list] = instances;
  list.event({ ...list.currentStatus, playing: true });
  expect(setAudioModeAsync).toHaveBeenCalledWith(expect.objectContaining({ shouldPlayInBackground: false }));
  expect(list.setActiveForLockScreen).not.toHaveBeenCalled();
  engine.close();
});

test('native session requests track commands and updates only changed metadata including artwork removal', async () => {
  isRunningInExpoGo.mockReturnValue(false);
  const { engine, instances } = setup();
  try {
    await engine.start();
    expect(setAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentMode: true, allowsRecording: false, interruptionMode: 'doNotMix', shouldPlayInBackground: true,
    });
    const [a, b] = catalog.tracks;
    const cover = { uri: 'file:///cover.jpg' };
    engine.setCatalog(buildCatalog([{ ...a, cover }, b]));
    engine.select(ids, 'a');
    const [list] = instances;
    expect(list.setActiveForLockScreen).toHaveBeenCalledWith(true,
      { title: 'a', artist: 'Artist', albumTitle: 'Album', artworkUrl: cover.uri },
      expect.objectContaining({ showNextTrack: true, showPreviousTrack: true, isLiveStream: false }));
    engine.setCatalog(buildCatalog([{ ...a, cover }, { ...b, artist: 'New' }]));
    expect(list.updateLockScreenMetadata).not.toHaveBeenCalled();
    engine.setForeground(false);
    list.currentIndex = 1;
    list.event({ ...list.currentStatus, playing: true, currentTime: 3 });
    expect(list.updateLockScreenMetadata.mock.calls).toEqual([[{ title: 'b', artist: 'New', albumTitle: 'Album' }]]);
    engine.setCatalog(buildCatalog([a, { ...b, title: 'Edited', cover }]));
    expect(list.updateLockScreenMetadata).toHaveBeenLastCalledWith({
      title: 'Edited', artist: 'Artist', albumTitle: 'Album', artworkUrl: cover.uri,
    });
    expect(list.setActiveForLockScreen).toHaveBeenCalledTimes(1);
    expect(list.play).toHaveBeenCalledTimes(1);
    list.remove.mockImplementation(() => { throw new Error('already removed'); });
    engine.close();
    expect(list.clearLockScreenControls).toHaveBeenCalledTimes(1);
    expect(list.release).toHaveBeenCalledTimes(1);
  } finally { engine.close(); }
});

test('a paused queue edit retains controls and switches to five second skips for one playable item', async () => {
  isRunningInExpoGo.mockReturnValue(false);
  const { engine, instances } = setup();
  try {
    engine.select(ids, 'a');
    const [first] = instances;
    first.event({ ...first.currentStatus, playing: true });
    first.event({ ...first.currentStatus, currentTime: 21 });
    engine.edit('b', 'remove');
    await Promise.resolve();
    const single = instances[1];
    expect(first.clearLockScreenControls).toHaveBeenCalledTimes(1);
    expect(single.setActiveForLockScreen).toHaveBeenCalledWith(true, expect.any(Object), {
      showNextTrack: false, showPreviousTrack: false, isLiveStream: false, showSeekForward: true,
      showSeekBackward: true, seekForwardIntervalSeconds: 5, seekBackwardIntervalSeconds: 5,
    });
    expect(single.play).not.toHaveBeenCalled();
    expect(single.seekTo).toHaveBeenCalledWith(21);
  } finally { engine.close(); }
});

test('foreground snapshots resync the lyrics clock and persist a paused remote seek without duplicate listeners', async () => {
  isRunningInExpoGo.mockReturnValue(false);
  const { engine, instances, db } = setup();
  try {
    engine.select(ids, 'a');
    const [list] = instances;
    list.event({ ...list.currentStatus, playing: true, currentTime: 76 });
    engine.setForeground(false);
    list.currentIndex = 1;
    list.snapshot.currentTime = 12;
    engine.setForeground(true);
    expect(engine.state).toMatchObject({ current: 'b', playing: false });
    expect(activeLine([{ timeMs: 0 }, { timeMs: 11000 }, { timeMs: 15000 }], engine.clock.position)).toBe(1);
    list.snapshot.currentTime = 39;
    list.event(list.currentStatus);
    expect(db.save).toHaveBeenLastCalledWith('playback', expect.objectContaining({ current: 'b', position: 39 }));
    for (let i = 0; i < 10; i++) {
      engine.setForeground(false);
      engine.setForeground(true);
    }
    expect(list.play).toHaveBeenCalledTimes(1);
    expect(list.setActiveForLockScreen).toHaveBeenCalledTimes(1);
    expect(instances).toHaveLength(1);
    expect(list.remove).not.toHaveBeenCalled();
    expect(list.pause).not.toHaveBeenCalled();
  } finally { engine.close(); }
});

test('iOS reconciles a silent remote pause only in foreground and never restarts on an interruption', () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  jest.useFakeTimers();
  isRunningInExpoGo.mockReturnValue(false);
  const { engine, instances } = setup();
  try {
    engine.select(ids, 'a');
    const [list] = instances;
    list.event({ ...list.currentStatus, playing: true });
    list.snapshot = { ...list.snapshot, currentTime: 43, playing: false, isBuffering: true };
    jest.advanceTimersByTime(13000);
    expect(engine.state).toMatchObject({ playing: false, loading: false, error: null });
    expect(engine.clock.position).toBe(43);
    engine.setForeground(false);
    expect(jest.getTimerCount()).toBe(0);
    list.snapshot = { ...list.snapshot, currentTime: 53, playing: true, isBuffering: false };
    engine.setForeground(true);
    engine.setForeground(true);
    expect(engine.state.playing).toBe(true);
    expect(list.play).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(1);
    engine.close();
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    engine.close();
    platform.restore();
    jest.useRealTimers();
  }
});

test('native shuffled order, repeat boundaries and paused remote seek round-trip via SQLite without autoplay', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const db = await repository(adapter(sqlite));
  isRunningInExpoGo.mockReturnValue(false);
  const { engine, instances } = setup();
  engine.db = db;
  let restored;
  try {
    engine.select(ids, 'b', true);
    const [list] = instances;
    expect(list.sources).toEqual([{ uri: 'file:///b' }, { uri: 'file:///a' }]);
    engine.repeat();
    expect(list.loop).toBe('all');
    engine.setForeground(false);
    list.currentIndex = 1;
    list.event({ ...list.currentStatus, playing: true });
    list.event({ ...list.currentStatus, didJustFinish: true, currentTime: 100 });
    expect(engine.state.ended).toBe(false);
    list.currentIndex = 0;
    list.event({ ...list.currentStatus, playing: true });
    expect(engine.state.current).toBe('b');
    engine.repeat();
    expect(list.loop).toBe('single');
    list.event({ ...list.currentStatus, didJustFinish: true, currentTime: 100 });
    list.event({ ...list.currentStatus, playing: true, currentTime: 1 });
    expect(engine.state).toMatchObject({ current: 'b', playing: true, ended: false });
    list.event({ ...list.currentStatus, currentTime: 1 });
    list.event({ ...list.currentStatus, currentTime: 47 });
    const saved = await db.read('playback');
    expect(saved).toMatchObject({ current: 'b', order: ['b', 'a'], repeat: 'single', shuffled: true, position: 47 });
    engine.close();
    restored = new Playback(db, catalog, await db.read('playback'), jest.fn());
    await restored.start();
    const second = instances[1];
    expect(second.sources).toEqual(list.sources);
    expect(second.loop).toBe('single');
    expect(second.seekTo).toHaveBeenCalledWith(47);
    expect(second.play).not.toHaveBeenCalled();
    expect(second.setActiveForLockScreen).not.toHaveBeenCalled();
  } finally {
    engine.close();
    restored?.close();
    await db.read('playback');
    sqlite.close();
  }
});

test('an actual native skip supersedes a pending local skip, even when a late finish arrives', () => {
  const { engine, instances } = setup();
  engine.select(ids, 'a');
  const [list] = instances;
  list.event({ ...list.currentStatus, playing: true });
  list.snapshot.isLoaded = false;
  list.pause.mockImplementation(() => list.event(list.currentStatus));
  engine.skip(1);
  expect(engine.state.current).toBe('b');
  list.currentIndex = 0;
  list.event({ ...list.currentStatus, isLoaded: true, currentTime: 8 });
  list.event({ ...list.currentStatus, currentIndex: 1, didJustFinish: true });
  expect(engine.state).toMatchObject({ current: 'a', playing: false, ended: false, loading: false });
  expect(engine.clock.position).toBe(8);
  expect(list.play).toHaveBeenCalledTimes(1);
  engine.close();
});

test('restore waits for duration and the load deadline checks native readiness after suspension', async () => {
  jest.useFakeTimers();
  const { engine, instances } = setup({ original: ids, current: 'b', position: 43 }, false);
  try {
    await engine.start();
    const [list] = instances;
    list.event({ ...list.currentStatus, isLoaded: true, duration: 0 });
    expect(engine.clock.position).toBe(43);
    list.snapshot.isLoaded = true;
    jest.advanceTimersByTime(12000);
    await Promise.resolve();
    expect(list.seekTo).toHaveBeenCalledWith(43);
    expect(list.play).not.toHaveBeenCalled();
    expect(engine.state.error).toBeNull();
  } finally {
    engine.close();
    jest.useRealTimers();
  }
});

test('failed control registration does not break playback or alert on every status tick', async () => {
  isRunningInExpoGo.mockReturnValue(false);
  const { engine, instances } = setup({ original: ids, current: 'a' });
  try {
    await engine.start();
    const [list] = instances;
    list.setActiveForLockScreen.mockImplementationOnce(() => { throw new Error('unavailable'); });
    engine.toggle();
    for (let currentTime = 1; currentTime <= 10; currentTime++) {
      list.event({ ...list.currentStatus, currentTime, playing: true });
    }
    expect(engine.state.playing).toBe(true);
    expect(engine.notify).toHaveBeenCalledTimes(1);
    expect(list.setActiveForLockScreen).toHaveBeenCalledTimes(1);
    expect(list.play).toHaveBeenCalledTimes(1);
  } finally { engine.close(); }
});

test.each(['android', 'ios'])('%s repeat off stops at the final item, then accepts a remote replay', os => {
  const platform = jest.replaceProperty(Platform, 'OS', os);
  jest.useFakeTimers();
  isRunningInExpoGo.mockReturnValue(false);
  const { engine, instances, db } = setup();
  try {
    engine.select(ids, 'b');
    const [list] = instances;
    list.event({ ...list.currentStatus, playing: true, currentTime: 99 });
    expect(jest.getTimerCount()).toBe(os === 'ios' ? 1 : 0);
    const skip = jest.spyOn(list, 'skipTo');
    list.event({ ...list.currentStatus, didJustFinish: true, currentTime: 100 });
    list.event(list.currentStatus);
    expect(engine.state).toMatchObject({ playing: false, ended: true, current: 'b' });
    expect(skip).toHaveBeenCalledWith(1);
    expect(list.pause).toHaveBeenCalledTimes(1);
    expect(db.save).toHaveBeenLastCalledWith('playback', expect.objectContaining({ position: 0 }));
    list.event({ ...list.currentStatus, playing: true, currentTime: 0.7 });
    expect(engine.state).toMatchObject({ playing: true, ended: false });
    expect(engine.clock.position).toBe(0.7);
    expect(list.play).toHaveBeenCalledTimes(1);
    expect(instances).toHaveLength(1);
  } finally {
    engine.close();
    platform.restore();
    jest.useRealTimers();
  }
});

test.each([true, false])('reopening the current ID preserves native state and queue when playing=%s', playing => {
  const { engine, instances } = setup();
  try {
    engine.select(ids, 'b', true, 'playlist');
    const [list] = instances;
    list.event({ ...list.currentStatus, playing, currentTime: 37 });
    const state = engine.state;
    for (const source of ['library', 'playlist', 'queue']) {
      engine.select(['b'], 'b', false, source);
    }
    expect(engine.state).toBe(state);
    expect(state).toMatchObject({ playing, repeat: 'all', order: ['b', 'a'], shuffled: true });
    expect(engine.clock.position).toBe(37);
    expect(list.seekTo).not.toHaveBeenCalled();
    expect(list.pause).not.toHaveBeenCalled();
    expect(list.play).toHaveBeenCalledTimes(1);
    expect(instances).toHaveLength(1);
    engine.select(ids, 'a', false);
    expect(engine.state).toMatchObject({ current: 'a', repeat: 'none' });
    expect(instances[1].play).toHaveBeenCalledTimes(1);
  } finally { engine.close(); }
});

test.each([[false, ids], [true, ids], [false, ['a']]])(
  'native playlist wrap resyncs the clock and metadata (shuffle=%s, tracks=%j)', (shuffle, tracks) => {
    const { engine, instances } = setup();
    isRunningInExpoGo.mockReturnValue(false);
    try {
      engine.select(tracks, 'a', shuffle, 'playlist');
      const [list] = instances;
      expect(list.loop).toBe('all');
      engine.setForeground(false);
      list.currentIndex = tracks.length - 1;
      list.event({ ...list.currentStatus, currentTime: 99, playing: true });
      list.event({ ...list.currentStatus, currentTime: 100, didJustFinish: true });
      list.currentIndex = 0;
      list.snapshot = { ...list.snapshot, playing: true, currentTime: 1 };
      engine.setForeground(true);
      expect(engine.state).toMatchObject({ current: 'a', playing: true, ended: false, order: tracks });
      expect(activeLine([{ timeMs: 0 }, { timeMs: 4000 }], engine.clock.position, 0)).toBe(0);
      expect(engine.clock.position).toBe(1);
      if (tracks.length > 1) expect(list.updateLockScreenMetadata).toHaveBeenLastCalledWith(
        expect.objectContaining({ title: 'a' }));
      expect(instances).toHaveLength(1);
    } finally { engine.close(); }
  });

test('explicit One and Off override playlist default across selections and restart', () => {
  const { engine, db } = setup();
  engine.select(ids, 'a', false, 'playlist');
  engine.repeat();
  engine.select(ids, 'b', false, 'playlist');
  expect(engine.native.loop).toBe('single');
  engine.repeat();
  engine.close();
  const { engine: restored } = setup(db.save.mock.calls.at(-1)[1]);
  try {
    restored.select(ids, 'a', false, 'playlist');
    expect(restored.native.loop).toBe('none');
  } finally { restored.close(); }
});

test('unchanged shuffle order and repeat changes retain the native session and playhead', () => {
  const { engine, instances } = setup();
  engine.select(['a'], 'a', false, 'playlist');
  const [list] = instances;
  list.event({ ...list.currentStatus, currentTime: 36, playing: true });
  engine.shuffle();
  engine.repeat();
  expect(engine.state).toMatchObject({ repeat: 'single', shuffled: true, current: 'a', playing: true });
  expect(engine.clock.position).toBe(36);
  expect(instances).toHaveLength(1);
  engine.close();
});

test.each([false, true])('seeking and changing shuffle order preserve track and play intent (playing=%s)', async playing => {
  const { engine, instances } = setup({ original: ids, order: ids, current: 'b' });
  try {
    await engine.start();
    const [list] = instances;
    Object.assign(list.snapshot, { currentTime: 14, playing });
    list.event(list.currentStatus);
    await engine.seek(27.3);
    expect(engine.state).toMatchObject({ playing, current: 'b', order: ids });
    expect(list.play).not.toHaveBeenCalled();
    expect(list.pause).not.toHaveBeenCalled();
    engine.shuffle();
    await Promise.resolve();
    expect(engine.state).toMatchObject({ current: 'b', original: ids, order: ['b', 'a'], shuffled: true });
    expect(instances[1].seekTo).toHaveBeenCalledWith(27.3);
    expect(instances[1].play).toHaveBeenCalledTimes(playing ? 1 : 0);
    expect(engine.clock.position).toBeCloseTo(27.3);
  } finally {
    engine.close();
  }
});

test('one absolute sleep deadline survives track changes and foreground expiry without autoplay', () => {
  jest.useFakeTimers();
  const { engine, instances, db } = setup();
  try {
    engine.select(ids, 'a');
    engine.sleep.set(5);
    engine.sleep.set(10);
    const deadline = engine.state.sleep.deadline;
    engine.skip(1);
    engine.shuffle();
    engine.repeat();
    engine.volume(0.45);
    expect(engine.state.sleep.deadline).toBe(deadline);
    const list = instances.at(-1);
    Object.assign(list.snapshot, { playing: true, currentTime: 37 });
    list.event(list.currentStatus);
    list.pause.mockImplementation(() => { list.snapshot.playing = false; });
    const { order, repeat } = engine.state;
    engine.setForeground(false);
    jest.setSystemTime(deadline + 3000);
    engine.setForeground(true);
    expect(list.pause).toHaveBeenCalledTimes(1);
    expect(engine.state).toMatchObject({ playing: false, order, repeat, current: 'b', volume: 0.45, shuffled: true, sleep: null });
    expect(engine.clock.position).toBe(37);
    const saved = db.save.mock.calls.at(-1)[1];
    expect(saved.sleep).toBeUndefined();
    const restart = setup(saved);
    expect(restart.engine.sleep.value).toBeNull();
    restart.engine.close();
  } finally { engine.close(); jest.useRealTimers(); }
});

test('paused sleep expiry, cancellation and replacement do not issue transport commands', async () => {
  jest.useFakeTimers();
  const { engine, instances } = setup({ original: ids, current: 'a' });
  try {
    await engine.start();
    engine.sleep.set(5);
    engine.sleep.set(10);
    jest.advanceTimersByTime(300000);
    expect(engine.state.sleep.minutes).toBe(10);
    engine.sleep.set(0);
    jest.advanceTimersByTime(300000);
    expect(engine.state.sleep).toBeNull();
    engine.sleep.set(5);
    jest.advanceTimersByTime(300000);
    expect(engine.state.sleep).toBeNull();
    expect(instances[0].pause).not.toHaveBeenCalled();
    expect(instances[0].play).not.toHaveBeenCalled();
  } finally { engine.close(); jest.useRealTimers(); }
});

test('Expo Go end timer isolates the decoder, keeps logical shuffle/repeat and cancels on manual skip', async () => {
  const { engine, instances } = setup();
  try {
    engine.select(ids, 'b', true, 'playlist');
    engine.repeat();
    engine.sleep.set('song');
    expect(instances.at(-1).sources).toHaveLength(1);
    expect(instances.at(-1).loop).toBe('none');
    await engine.seek(65);
    expect(engine.state.sleep.track).toBe('b');
    engine.skip(1);
    expect(engine.state.sleep).toBeNull();
    expect(engine.state.current).toBe('a');
    expect(instances.at(-1).sources).toHaveLength(2);
    engine.sleep.set('song');
    const list = instances.at(-1);
    list.event({ ...list.currentStatus, currentTime: 100, didJustFinish: true });
    expect(engine.state).toMatchObject({ sleep: null, ended: true, playing: false, current: 'a',
      order: ['b', 'a'], shuffled: true, repeat: 'single' });
    engine.toggle();
    expect(instances.at(-1).sources).toHaveLength(2);
    expect(instances.at(-1).loop).toBe('single');
  } finally { engine.close(); }
});

test('native timer events are bound to the active generation and teardown releases subscriptions', () => {
  const { engine, instances } = setup();
  let callback;
  const remove = jest.fn();
  const bridge = { addListener: jest.fn((_, cb) => { callback = cb; return { remove }; }), arm: jest.fn(), cancel: jest.fn() };
  engine.sleep.bridge = bridge;
  try {
    engine.select(ids, 'a', false, 'playlist');
    engine.sleep.set(5);
    const stale = callback;
    const old = engine.sleep.token;
    engine.sleep.set('song');
    stale({ token: old });
    expect(engine.state.sleep.track).toBe('a');
    expect(instances[0].loop).toBe('none');
    callback({ token: engine.sleep.token });
    expect(instances[0].loop).toBe('all');
    expect(engine.state).toMatchObject({ ended: true, playing: false, sleep: null });
    expect(remove).toHaveBeenCalledTimes(2);
  } finally { engine.close(); }
});

test('history credits genuine movement once across seeks, buffering, pause, foreground and playlist rebuild', async () => {
  jest.useFakeTimers();
  const { engine, instances, db } = setup();
  db.recordPlay = jest.fn(async () => {});
  function emit(position, playing = true, isBuffering = false) {
    jest.advanceTimersByTime(1000);
    const list = instances.at(-1);
    Object.assign(list.snapshot, { currentTime: position, playing, isBuffering, duration: 12 });
    list.event(list.currentStatus);
  }
  try {
    engine.select(ids, 'b');
    emit(0);
    emit(1);
    await engine.seek(7);
    emit(8);
    emit(8, false);
    emit(8, false);
    emit(8, true, true);
    emit(8);
    emit(9);
    const token = engine.history.session.token;
    engine.shuffle();
    await Promise.resolve();
    engine.repeat();
    expect(engine.history.session.token).toBe(token);
    await engine.seek(1);
    emit(1);
    emit(2);
    emit(3);
    expect(db.recordPlay).not.toHaveBeenCalled();
    emit(4);
    emit(5);
    emit(5);
    engine.setForeground(false);
    engine.setForeground(true);
    expect(db.recordPlay).toHaveBeenCalledTimes(1);
    expect(db.recordPlay).toHaveBeenCalledWith('b', token, expect.any(Number));
  } finally { engine.close(); jest.useRealTimers(); }
});

test('continuous repeat-one boundary can qualify again while a backward seek cannot', async () => {
  jest.useFakeTimers();
  const { engine, instances, db } = setup();
  db.recordPlay = jest.fn(async () => {});
  try {
    engine.select(ids, 'a', false, 'playlist');
    engine.repeat();
    const [list] = instances;
    function sample(position) {
      jest.advanceTimersByTime(500);
      Object.assign(list.snapshot, { currentTime: position, duration: 4, playing: true });
      list.event(list.currentStatus);
    }
    for (let i = 0; i < 8; i++) sample(i / 2);
    await engine.seek(0);
    for (let i = 0; i < 8; i++) sample(i / 2);
    expect(db.recordPlay).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 6; i++) sample(i / 2);
    expect(db.recordPlay).toHaveBeenCalledTimes(2);
  } finally { engine.close(); jest.useRealTimers(); }
});

test('a sleep deadline cancels delayed resume during a playlist seek', async () => {
  jest.useFakeTimers();
  const { engine, instances } = setup({ original: ids, current: 'a' });
  try {
    await engine.start();
    const [native] = instances;
    let release;
    native.seekTo.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
    const pending = engine.seek(18, true);
    engine.sleep.set(5);
    jest.setSystemTime(engine.sleep.value.deadline + 1000);
    engine.setForeground(true);
    release();
    await pending;
    expect(engine.state.sleep).toBeNull();
    expect(native.play).not.toHaveBeenCalled();
  } finally { engine.close(); jest.useRealTimers(); }
});

test('end of song respects cancellation, decoding errors, removals and a missing player', () => {
  const { engine, instances } = setup();
  try {
    engine.sleep.set('song');
    expect(engine.sleep.value).toBeNull();
    engine.select(ids, 'a', false, 'playlist');
    engine.sleep.set('song');
    engine.sleep.set(0);
    expect(instances.at(-1).sources).toHaveLength(2);
    expect(instances.at(-1).loop).toBe('all');
    engine.sleep.set('song');
    engine.edit('a', 'remove');
    expect(engine.state).toMatchObject({ current: 'b', sleep: null });
    engine.sleep.set('song');
    const player = instances.at(-1);
    player.event({ ...player.currentStatus, error: { code: 1 } });
    expect(engine.state.sleep).toBeNull();
    expect(engine.native).toBeNull();
  } finally { engine.close(); }
});

test('confirmed play records once before progress, including a short skip and native advance', async () => {
  const { engine, instances, db } = setup({ original: ids, current: 'a' });
  try {
    await engine.start();
    const [list] = instances;
    engine.select(ids, 'a');
    list.event({ ...list.currentStatus, playing: true, isBuffering: true });
    list.event({ ...list.currentStatus, playing: true, isLoaded: false });
    expect(db.recordStart).not.toHaveBeenCalled();
    const start = { ...list.currentStatus, playing: true };
    list.event(start);
    await Promise.resolve();
    expect(engine.state.historyRevision).toBe(1);
    expect(db.recordStart).toHaveBeenCalledTimes(1);
    list.event({ ...start, playing: false, currentTime: 2 });
    list.event({ ...start, currentTime: 2 });
    engine.select(ids, 'a');
    list.currentIndex = 1;
    list.event({ ...start, currentIndex: 1 });
    list.event(start);
    list.event({ ...start, didJustFinish: true, currentTime: 100 });
    expect(db.recordStart.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
    expect(db.recordPlay).not.toHaveBeenCalled();
    expect(engine.state.current).toBe('b');
  } finally { engine.close(); }
});

test('decoder failure before start cannot enter either ranking', () => {
  const { engine, instances, db } = setup();
  try {
    engine.select(ids, 'a');
    const [list] = instances;
    list.event({ ...list.currentStatus, playing: true, error: 'corrupt' });
    expect(db.recordStart).not.toHaveBeenCalled();
    expect(db.recordPlay).not.toHaveBeenCalled();
  } finally { engine.close(); }
});

test('delayed, burst and sparse native samples qualify at half, before completion', async () => {
  jest.useFakeTimers();
  const { engine, instances, db } = setup();
  try {
    engine.select(['a'], 'a');
    const [list] = instances;
    function emit(ms, currentTime, didJustFinish = false) {
      jest.advanceTimersByTime(ms);
      Object.assign(list.snapshot, { currentTime, duration: 20, playing: !didJustFinish, didJustFinish });
      list.event(list.currentStatus);
    }
    emit(0, 0);
    emit(540, 0.3);
    emit(60, 0.6);
    emit(0, 0.6);
    engine.setForeground(false);
    emit(9200, 9.8);
    expect(db.recordPlay).not.toHaveBeenCalled();
    emit(200, 10);
    expect(db.recordPlay).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(engine.state.historyRevision).toBe(2);
    engine.setForeground(true);
    emit(10000, 20, true);
    emit(0, 20, true);
    expect(db.recordPlay).toHaveBeenCalledTimes(1);
  } finally { engine.close(); jest.useRealTimers(); }
});

test('four minutes requires two minutes of movement, ignoring remote jumps and paused time', () => {
  jest.useFakeTimers();
  const { engine, instances, db } = setup();
  try {
    engine.select(ids, 'a');
    const [list] = instances;
    function emit(ms, currentTime, playing = true) {
      jest.advanceTimersByTime(ms);
      list.event({ ...list.currentStatus, currentTime, duration: 240, playing });
    }
    emit(0, 0);
    emit(30000, 30);
    emit(0, 180);
    emit(0, 40);
    emit(10000, 50, false);
    emit(60000, 50);
    emit(77600, 127.6);
    expect(db.recordPlay).not.toHaveBeenCalled();
    emit(2400, 130);
    expect(db.recordPlay).toHaveBeenCalledTimes(1);
  } finally { engine.close(); jest.useRealTimers(); }
});

function transportFixture(loaded = true) {
  const context = setup({}, loaded);
  const tracks = ['d', 'b', 'a', 'c'].map(id => ({
    id, title: id.toUpperCase(), artist: 'Test', album: 'Test', uri: 'file:///' + id,
  }));
  context.engine.setCatalog(buildCatalog(tracks));
  return context;
}

test.each([1, -1])('skip %i starts at the live native item before its transition event arrives', direction => {
  const { engine, instances } = transportFixture();
  try {
    engine.select(['a', 'b', 'c', 'd'], 'b');
    const [list] = instances;
    list.snapshot.playing = true;
    list.event(list.currentStatus);
    const stale = list.currentStatus;
    list.currentIndex = 2; // Automatic transition or system command, JS callback still queued.
    const delayed = list.currentStatus;
    engine.skip(direction);
    list.event(delayed);
    list.event({ ...stale, didJustFinish: true });
    expect(list.currentIndex).toBe(2 + direction);
    expect(engine.state.current).toBe(direction === 1 ? 'd' : 'b');
    expect(engine.nativeOrder[list.currentIndex]).toBe(engine.state.current);
    expect(instances).toHaveLength(1);
  } finally { engine.close(); }
});

test('cross-list selection recognizes a native skip even before the paused status arrives', () => {
  const { engine, instances } = transportFixture();
  try {
    engine.select(['d', 'c', 'b'], 'd', false, 'playlist');
    const [list] = instances;
    list.currentIndex = 1;
    list.snapshot.currentTime = 13;
    engine.select(['a', 'b', 'c', 'd'], 'c');
    expect(instances).toHaveLength(1);
    expect(engine.state).toMatchObject({ order: ['d', 'c', 'b'], current: 'c', playing: false });
    expect(engine.clock.position).toBe(13);
    expect(list.play).toHaveBeenCalledTimes(1);
  } finally { engine.close(); }
});

test.each([true, false])('a file disappearing before rescan does not consume Next (playing=%s)', playing => {
  const { engine, instances } = transportFixture();
  try {
    const order = ['a', 'b', 'c', 'd'];
    engine.select(order, 'b');
    const [old] = instances;
    old.event({ ...old.currentStatus, playing: true });
    if (!playing) engine.toggle();
    available.mockImplementation(track => track.id !== 'c');
    engine.skip(1);
    expect(engine.state).toMatchObject({ current: 'd', order, error: null });
    const active = engine.native;
    expect(engine.nativeOrder).toEqual(['a', 'b', 'd']);
    expect(active.currentIndex).toBe(2);
    expect(active.play).toHaveBeenCalledTimes(playing ? 1 : 0);
    old.event({ ...old.currentStatus, didJustFinish: true });
    expect(engine.state.current).toBe('d');
    engine.skip(-1);
    expect(engine.state.current).toBe('b');
    available.mockReturnValue(true);
    engine.skip(1);
    expect(engine.state.current).toBe('c');
    expect(engine.nativeOrder[engine.native.currentIndex]).toBe('c');
  } finally {
    available.mockReturnValue(true);
    engine.close();
  }
});

test('a missing tail cannot detach the playing item or send an invalid index', () => {
  const { engine, instances } = transportFixture();
  try {
    engine.select(['a', 'b', 'c'], 'b');
    const [list] = instances;
    list.event({ ...list.currentStatus, playing: true, currentTime: 17 });
    available.mockImplementation(track => track.id !== 'c');
    engine.skip(1);
    expect(engine.native).toBe(list);
    expect(engine.state).toMatchObject({ current: 'b', playing: true, error: null });
    expect(engine.clock.position).toBe(17);
    engine.repeat();
    engine.skip(1);
    expect(engine.state.current).toBe('a');
  } finally {
    available.mockReturnValue(true);
    engine.close();
  }
});

test('rapid Next while loading preserves each request and ignores retired playlists', () => {
  const { engine, instances } = transportFixture(false);
  try {
    engine.select(['a', 'b', 'c', 'd'], 'b');
    engine.skip(1);
    engine.skip(1);
    const active = engine.native;
    active.event({ ...active.currentStatus, isLoaded: true });
    for (const old of instances.slice(0, -1)) {
      old.event({ ...old.currentStatus, isLoaded: true, playing: true });
      expect(old.play).not.toHaveBeenCalled();
    }
    expect(active.play).toHaveBeenCalledTimes(1);
    expect(engine.nativeOrder[active.currentIndex]).toBe('d');
    expect(engine.state.current).toBe('d');
  } finally { engine.close(); }
});

test('All Songs and playlists dispatch wheel transport against the active collection across screens', async () => {
  const { engine, instances, db } = transportFixture();
  const lists = [{ id: 2, name: 'Mix', ids: ['b', 'd', 'a'] }];
  const session = { settings: { welcomed: true, theme: 'Silver', haptics: false }, catalog: engine.catalog, engine, db, lists };
  useLibrary.mockReturnValue({ session });
  const button = name => screen.getByRole('button', { name });
  const tap = name => fireEvent.press(button(name));
  const wheel = name => fireEvent(button(name), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
  const next = () => wheel('Next track');
  const previous = () => wheel('Previous track');
  const back = () => wheel('Menu');
  const at = (id, index) => {
    expect(engine.state.current).toBe(id);
    expect(engine.native.currentIndex).toBe(index);
    expect(engine.native.sources[index].uri).toBe('file:///' + id);
  };
  try {
    await render(<App />);
    await tap('Music');
    await tap('All Songs');
    await tap('B');
    at('b', 1);
    expect(engine.state.order).toEqual(['a', 'b', 'c', 'd']);
    await next();
    at('c', 2);
    await previous();
    at('b', 1);
    await back();
    await next();
    at('c', 2);
    await previous();
    at('b', 1);
    await wheel('Play or pause');
    await back();
    await back();
    await tap('Playlists');
    await tap('Mix');
    await tap('B');
    expect(instances).toHaveLength(1);
    await next();
    at('c', 2);
    expect(engine.native.play).toHaveBeenCalledTimes(5);
    await back();
    await tap('D');
    at('d', 1);
    expect(engine.state).toMatchObject({ order: ['b', 'd', 'a'], repeat: 'all' });
    await back();
    await next();
    at('a', 2);
    await previous();
    at('d', 1);
    await back();
    await back();
    await tap('Music');
    await tap('All Songs');
    await tap('D');
    expect(instances).toHaveLength(2);
    await next();
    at('a', 2);
    await back();
    await tap('C');
    at('c', 2);
    expect(engine.state).toMatchObject({ order: ['a', 'b', 'c', 'd'], repeat: 'none' });
  } finally { engine.close(); }
});

test('shuffle rebuild and repeated wrap skips exclude unreadable files without changing logical membership', () => {
  const { engine } = transportFixture();
  try {
    const order = ['a', 'b', 'c', 'd'];
    engine.select(order, 'a', false, 'playlist');
    available.mockImplementation(track => !['b', 'c'].includes(track.id));
    engine.skip(1);
    expect(engine.state.current).toBe('d');
    engine.shuffle();
    expect(engine.state.original).toEqual(order);
    expect(engine.nativeOrder).toEqual(['d', 'a']);
    for (let i = 0; i < 30; i++) {
      engine.skip(1);
      expect(engine.state.current).toBe(i % 2 ? 'd' : 'a');
      expect(engine.nativeOrder[engine.native.currentIndex]).toBe(engine.state.current);
    }
    engine.shuffle();
    expect(engine.nativeOrder).toEqual(['a', 'd']);
    available.mockReturnValue(true);
    engine.skip(-1);
    expect(engine.nativeOrder).toEqual(order);
    expect(engine.state.current).toBe('c');
  } finally {
    available.mockReturnValue(true);
    engine.close();
  }
});
