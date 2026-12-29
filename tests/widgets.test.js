import { jest } from '@jest/globals';
import { widgetRows, connectWidgets, listenForWidgetOpen, widgetMetadata } from '../src/widgets/bridge';

const id = 'c'.repeat(64);
const art = 'a'.repeat(64) + '.png';
function setup() {
  const song = { id, artist: 'Ana', title: 'Song', album: 'EP', artwork: art,
    cover: { uri: 'file:///private/cover' }, uri: 'content://user/library', lyrics: 'private' };
  const state = { current: id, order: [id], repeat: 'none', shuffled: false };
  const listeners = new Set();
  const engine = {
    getState: () => state, catalog: { songs: [song], byId: new Map([[id, song]]) },
    native: {}, nativeOrder: [id], wantsPlayback: () => !!state.playing,
    skip: jest.fn(), toggle: jest.fn(),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const events = {};
  const native = { bindPlayer: jest.fn(), idle: jest.fn(), detach: jest.fn(),
    addListener(name, fn) {
      events[name] = fn;
      return { remove: () => { delete events[name]; } };
    },
  };
  return { engine, native, events, listeners, song, state, notify: () => listeners.forEach(fn => fn()) };
}

test('publishes a path-free immutable projection and no queue contents or private fields', () => {
  const { engine, native, song } = setup();
  const link = connectWidgets(engine, 'Retro', native);
  const [playlist, raw] = native.bindPlayer.mock.calls[0];
  expect(playlist).toBe(engine.native);
  song.title = 'Changed';
  expect(JSON.parse(raw)).toMatchObject({ version: 1, trackId: id, theme: 'Retro',
    title: 'Song', artist: 'Ana', album: 'EP', artwork: art, library: true, index: 0 });
  expect(raw).not.toMatch(/private|content:|file:|lyrics|order/);
  expect(engine.toggle).not.toHaveBeenCalled();
  link.close();
});

test('empty library, absent metadata, missing covers, traversal and unavailable files', () => {
  const { engine, song } = setup();
  Object.assign(song, { artist: '', album: null, title: ' ', artwork: '../' + art });
  expect(widgetMetadata(engine, 'Silver')).toMatchObject({ title: 'Unknown Title',
    artist: 'Unknown Artist', album: 'Unknown Album', artwork: null });
  song.artwork = art;
  song.cover = null;
  expect(widgetMetadata(engine, 'Silver').artwork).toBeNull();
  engine.catalog.songs = [];
  song.unavailable = true;
  expect(widgetMetadata(engine, 'Silver')).toMatchObject({ library: false, unavailable: true,
    title: '', trackId: null, artwork: null });
  engine.native = null;
  engine.catalog.byId.clear();
  engine.getState().current = null;
  const { native } = setup();
  connectWidgets(engine, 'Silver', native).close();
  expect(JSON.parse(native.idle.mock.calls[0][0])).toMatchObject({ library: false, unavailable: false });
});

test('coalesces load notifications, resyncs on artwork, theme, ranking and queue replacement', async () => {
  const { engine, native, notify, state, song, events, listeners } = setup();
  const link = connectWidgets(engine, 'Silver', native);
  notify();
  notify();
  await Promise.resolve();
  expect(native.bindPlayer).toHaveBeenCalledTimes(1);
  song.cover = null;
  link.refresh('Midnight');
  expect(JSON.parse(native.bindPlayer.mock.calls[1][1])).toMatchObject({ theme: 'Midnight', artwork: null });
  state.historyRevision = 4;
  notify();
  await Promise.resolve();
  expect(native.bindPlayer).toHaveBeenCalledTimes(3);
  notify();
  engine.native = {};
  state.shuffled = true;
  state.repeat = 'all';
  notify();
  await Promise.resolve();
  expect(native.bindPlayer).toHaveBeenCalledTimes(4);
  expect(native.bindPlayer.mock.calls[3][0]).toBe(engine.native);
  expect(JSON.parse(native.bindPlayer.mock.calls[3][1])).toMatchObject({ shuffled: true, repeat: 'all' });
  notify();
  link.close();
  await Promise.resolve();
  expect(native.detach).toHaveBeenCalledTimes(1);
  expect(events.transport).toBeUndefined();
  expect(listeners.size).toBe(0);
  expect(native.bindPlayer).toHaveBeenCalledTimes(4);
});

test('JS routes exceptional transport once, ignoring duplicates, old tracks and replaced players', () => {
  const { engine, native, events, state } = setup();
  const link = connectWidgets(engine, 'Silver', native);
  const send = (action, serial, more) => events.transport({ action, serial, revision: 1, trackId: id, ...more });
  send('PLAY', 1);
  send('PLAY', 1);
  state.playing = true;
  send('PLAY', 2);
  send('NEXT', 3);
  send('NEXT', 3);
  send('PREVIOUS', 4);
  send('UNKNOWN', 5);
  send('PREVIOUS', 6, { revision: 0 });
  send('NEXT', 7, { trackId: 'old' });
  engine.seeking = {};
  send('NEXT', 8);
  engine.seeking = null;
  engine.native = {};
  send('NEXT', 9);
  expect(engine.toggle).toHaveBeenCalledTimes(1);
  expect(engine.skip.mock.calls).toEqual([[1], [-1]]);
  link.close();
});

test('Now Playing requests are consumed once on mount or warm launch and subscriptions removed', () => {
  const { events, native } = setup();
  const open = jest.fn();
  native.consumeNowPlaying = jest.fn().mockReturnValueOnce(true).mockReturnValueOnce(false).mockReturnValueOnce(true);
  const close = listenForWidgetOpen(open, native);
  events.destination();
  events.destination();
  expect(open).toHaveBeenCalledTimes(2);
  close();
  expect(events.destination).toBeUndefined();
});

test('no bridge in Expo Go requires no subscriptions, events or playback', () => {
  const { engine, listeners } = setup();
  expect(connectWidgets(engine, 'Retro', null)).toBeUndefined();
  expect(listenForWidgetOpen(jest.fn(), null)).toBeUndefined();
  expect(listeners.size).toBe(0);
  expect(engine.toggle).not.toHaveBeenCalled();
});

test('Pocket navigation consumes only supported destinations without issuing playback commands', () => {
  const { events, native, engine } = setup();
  const open = jest.fn();
  native.consumeDestination = jest.fn()
    .mockReturnValueOnce('MAIN_MENU')
    .mockReturnValueOnce('NOW_PLAYING')
    .mockReturnValueOnce('PLAY');
  const close = listenForWidgetOpen(open, native);
  events.destination();
  events.destination();
  events.destination();
  expect(open.mock.calls).toEqual([['MAIN_MENU'], ['NOW_PLAYING']]);
  expect(engine.toggle).not.toHaveBeenCalled();
  close();
  expect(events.destination).toBeUndefined();
});

test('cold recent shortcut is consumed once and See All is navigation only', () => {
  const { events, native } = setup();
  native.consumeDestination = jest.fn().mockReturnValueOnce('CARD:' + id)
    .mockReturnValueOnce('CARD:invalid').mockReturnValueOnce('RECENT');
  const open = jest.fn();
  const close = listenForWidgetOpen(open, native);
  events.destination();
  events.destination();
  expect(open.mock.calls).toEqual([['CARD', id], ['RECENT']]);
  close();
});

test('widget settings explain unsupported builds without transport access', () => {
  for (const native of [null, {}]) {
    expect(widgetRows(native)).toMatchObject([{ action: 'widgetHelp', help: expect.stringMatching(/iOS and in Expo Go/) }]);
  }
});

test('widget settings distinguish copies and leave playback alone', () => {
  const { native, engine } = setup();
  native.installedWidgets = () => ['Retro', 'Follow app'].map((theme, i) => ({ title: 'Mini Player', id: String(i + 1), theme }));
  expect(widgetRows(native).slice(1)).toMatchObject([
    { title: 'Mini Player #1', subtitle: 'Retro' }, { title: 'Mini Player #2', subtitle: 'Follow app' },
  ]);
  expect(engine.toggle).not.toHaveBeenCalled();
});
