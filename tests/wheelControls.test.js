import { jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { useLibrary } from '../src/store/useLibrary';
import { buildCatalog } from '../src/library/catalog';
import App from '../App';

jest.mock('../src/games/feedback', () => ({
  ...jest.requireActual('../src/games/feedback'), gameAudioAvailable: true,
}));

let mockSlider;
let mockWheelPan;
jest.mock('react-native-gesture-handler', () => {
  const gestures = jest.requireActual('react-native-gesture-handler');
  return {
    ...gestures,
    usePanGesture(config) {
      if (config.failOffsetY && config.disableReanimated) mockSlider = config;
      if (config.onTouchesDown && config.onTouchesUp) mockWheelPan = config;
      return gestures.usePanGesture(config);
    },
  };
});

let mockWheel;
jest.mock('../src/components/ClickWheel', () => {
  const Wheel = jest.requireActual('../src/components/ClickWheel').default;
  return function TestWheel(props) {
    mockWheel = props;
    return <Wheel {...props} />;
  };
});

jest.mock('../src/store/useLibrary', () => ({ useLibrary: jest.fn() }));

const tap = name => fireEvent.press(screen.getByRole('button', { name }));
const key = (name, actionName = 'activate') => fireEvent(screen.getByRole('button', { name }),
  'accessibilityAction', { nativeEvent: { actionName } });
const rotate = steps => act(async () => mockWheel.onStep(steps));

function setup(preferences = {}, db = {}) {
  const catalog = buildCatalog(['A', 'B', 'C'].map(id => ({ id, artist: 'Artist', album: 'Album', title: 'Song ' + id })));
  let playback = { current: 'C', order: ['B', 'C'], playing: true };
  const listeners = new Set();
  const engine = { getState: () => playback, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); }, toggle: jest.fn(), skip: jest.fn(), select: jest.fn() };
  const change = jest.fn(async () => true);
  const playClick = jest.fn();
  useLibrary.mockImplementation(function useSession() {
    const [settings, set] = useState({ welcomed: true, theme: 'Silver', wheelSound: true, wheelVolume: 100, ...preferences });
    return { session: { settings, catalog, engine, db, lists: [{ id: 1, name: 'Favorites', ids: ['B'] }] },
      change, playClick, configure: patch => set(prev => ({ ...prev, ...patch })) };
  });
  const publish = patch => {
    playback = { ...playback, ...patch };
    listeners.forEach(fn => fn());
  };
  return { engine, playClick, change, publish, update: patch => act(async () => publish(patch)) };
}

test('wheel keys and holds click once each while display actions stay silent', async () => {
  const { playClick } = setup();
  await render(<App />);
  await tap('Music');
  await tap('All Songs');
  await tap('Back');
  expect(playClick).not.toHaveBeenCalled();
  await key('Menu');
  await key('Select highlighted item');
  await key('Play or pause');
  await key('Next track');
  await key('Previous track');
  await tap('All Songs');
  await key('Select highlighted item', 'longpress');
  await key('Menu', 'longpress');
  expect(playClick.mock.calls).toEqual(Array(7).fill([1]));
});

test('slider touch is silent and wheel adjustment previews the new gain without changing playback', async () => {
  const { playClick, update } = setup();
  await render(<App />);
  await tap('Settings');
  const slider = screen.getByTestId('wheel-slider');
  await fireEvent(slider, 'layout', { nativeEvent: { layout: { width: 212 } } });
  expect(screen.getByText('100%')).toBeOnTheScreen();
  for (const percent of [30, 70]) {
    await act(async () => mockSlider.onActivate({ x: 110 }));
    await act(async () => mockSlider.onUpdate({ x: 6 + 2 * percent }));
    await update({ playing: percent === 70 });
    expect(screen.getByText(percent + '%')).toBeOnTheScreen();
    await act(async () => mockSlider.onDeactivate({ canceled: false, x: 6 + 2 * percent }));
    await update({ playing: false });
    expect(screen.getByText(percent + '%')).toBeOnTheScreen();
  }
  await act(async () => mockSlider.onActivate({ x: 140 }));
  await act(async () => mockSlider.onDeactivate({ canceled: true, x: 206 }));
  expect(screen.getByText('67%')).toBeOnTheScreen();
  await act(async () => mockSlider.onActivate({ x: 144 }));
  await act(async () => mockSlider.onDeactivate({ canceled: false, x: 146 }));
  await fireEvent.press(screen.getByText('Wheel sound volume'));
  expect(playClick).not.toHaveBeenCalled();
  await rotate(-2);
  expect(playClick).toHaveBeenCalledWith(2, 60);
  expect(screen.getByText('‹ 60% ›')).toBeOnTheScreen();
  await key('Finish wheel volume');
  await tap('Wheel sound');
  expect(mockSlider.enabled).toBe(false);
  expect(screen.getByRole('adjustable', { name: 'Wheel sound volume', disabled: true })).toBeOnTheScreen();
});

test('entry selects the current ID once, progression moves only the label, return follows the paused song', async () => {
  const { engine, update } = setup();
  await render(<App />);
  const selected = name => screen.getByRole('button', { name, selected: true });
  await tap('Music');
  await tap('All Songs');
  expect(selected('Song C')).toBeOnTheScreen();
  await rotate(-2);
  expect(selected('Song A')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Song C', value: { text: 'Currently Playing' } })).toBeOnTheScreen();
  await update({ current: 'B', playing: false });
  expect(selected('Song A')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Song B', value: { text: 'Paused' } })).toBeOnTheScreen();
  await tap('Back');
  await tap('All Songs');
  expect(selected('Song B')).toBeOnTheScreen();
  await key('Menu', 'longpress');
  await tap('Playlists');
  await tap('Favorites');
  expect(selected('Song B')).toBeOnTheScreen();
  await update({ current: 'C', playing: true });
  await tap('Back');
  await tap('Favorites');
  expect(selected('Song B')).toBeOnTheScreen();
  expect(screen.queryByText('Currently Playing')).toBeNull();
  expect(screen.queryByText('Paused')).toBeNull();
  expect(engine.select).not.toHaveBeenCalled();
  expect(engine.getState().order).toEqual(['B', 'C']);
});

test.each(['Silver', 'Midnight', 'Retro'])('Now Playing short press and hold remain distinct in %s', async theme => {
  const { engine, update, publish } = setup();
  const clock = { position: 25, duration: 90 };
  Object.assign(engine, { subscribeClock: () => () => {}, getClock: () => clock, volume: jest.fn(), seek: jest.fn(),
    shuffle: jest.fn(() => publish({ shuffled: true })),
    repeat: jest.fn(() => publish({ repeat: { none: 'all', all: 'single', single: 'none' }[engine.getState().repeat] })) });
  await update({ volume: 0.5, shuffled: false, repeat: 'none' });
  await render(<App />);
  await tap('Settings');
  await tap('Appearance');
  await fireEvent.press(screen.getByRole('radio', { name: theme }));
  await key('Menu', 'longpress');
  await tap('Now Playing');
  expect(screen.getByText('Hold center for more options')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Show Lyrics' })).toBeOnTheScreen();
  await rotate(2);
  expect(engine.volume).toHaveBeenCalledWith(0.6);
  await key('Switch to seek');
  await rotate(-1);
  expect(engine.seek).toHaveBeenCalledWith(20);
  await key('Switch to volume');
  const middle = mockWheel.diameter / 2;
  const contact = { numberOfTouches: 1, changedTouches: [{ x: middle, y: middle }] };
  jest.useFakeTimers();
  try {
    await act(async () => mockWheelPan.onTouchesDown(contact));
    await act(async () => jest.advanceTimersByTime(600));
    await act(async () => mockWheelPan.onTouchesUp(contact));
  } finally {
    jest.useRealTimers();
  }
  expect(screen.getByText('Playback Options')).toBeOnTheScreen();
  expect(engine.shuffle).not.toHaveBeenCalled();
  await key('Select highlighted item');
  expect(engine.shuffle).toHaveBeenCalledTimes(1);
  await rotate(1);
  for (const mode of ['All', 'One', 'Off']) {
    await key('Select highlighted item');
    expect(screen.getByRole('button', { name: 'Repeat', value: { text: mode } })).toBeOnTheScreen();
  }
  await key('Menu');
  expect(screen.getByText('Shuffle On')).toBeOnTheScreen();
  expect(screen.getByText('Repeat Off')).toBeOnTheScreen();
  expect(engine.seek).toHaveBeenCalledTimes(1);
  expect(engine.select).not.toHaveBeenCalled();
});

const select = () => key('Select highlighted item');
const glass = () => screen.getByTestId('display-glass').props.pointerEvents;

test('new library offers a one-time touch choice and either input can confirm it', async () => {
  setup({ touchSetup: true });
  const first = await render(<App />);
  expect(screen.getByText('Would you like to enable touchscreen controls?')).toBeOnTheScreen();
  await tap('Enable touchscreen');
  expect(glass()).toBe('auto');
  await tap('Settings');
  await key('Menu');
  expect(screen.queryByText('Click wheel only')).toBeNull();
  await first.unmount();
  await render(<App />);
  await rotate(1);
  await select();
  expect(glass()).toBe('none');
  expect(screen.getByText('Main Menu')).toBeOnTheScreen();
});

test('touch off blocks display without blocking the wheel, transport or recovery', async () => {
  const { engine } = setup();
  await render(<App />);
  await tap('Settings');
  await tap('Touchscreen Controls');
  expect(glass()).toBe('none');
  await tap('Appearance');
  expect(screen.getByText('Settings')).toBeOnTheScreen();
  await key('Menu');
  await tap('Music');
  expect(screen.getByText('Main Menu')).toBeOnTheScreen();
  await key('Play or pause');
  expect(engine.toggle).toHaveBeenCalledTimes(1);
  await select();
  await rotate(3);
  await select();
  expect(glass()).toBe('auto');
  await tap('Appearance');
  expect(screen.getByText('Retro')).toBeOnTheScreen();
  expect(engine.select).not.toHaveBeenCalled();
});

test('wheel-only cold launch supports a playlist name, save and cancellation inside the display', async () => {
  const { change } = setup({ touchscreen: false });
  await render(<App />);
  await rotate(2);
  await select();
  await select();
  await key('Select editor item');
  await fireEvent.changeText(screen.getByLabelText('Playlist name'), 'Morning');
  await key('Select editor item');
  await rotate(1);
  await key('Select editor item');
  expect(change).toHaveBeenCalledWith('create', expect.objectContaining({ name: 'Morning' }));
  await select();
  await key('Menu');
  expect(screen.getByText('Playlists')).toBeOnTheScreen();
  expect(change).toHaveBeenCalledTimes(1);
});

test('wheel-only mode removes the lyric button but retains the menu route', async () => {
  const { engine } = setup({ touchscreen: false });
  const clock = { position: 25, duration: 90 };
  Object.assign(engine, { subscribeClock: () => () => {}, getClock: () => clock });
  await render(<App />);
  await rotate(3);
  await select();
  expect(screen.queryByText('Show Lyrics')).toBeNull();
  expect(screen.getByText('Hold center for more options')).toBeOnTheScreen();
  await key('Switch to seek', 'longpress');
  expect(screen.getByText('Show Lyrics')).toBeOnTheScreen();
});

test('wheel-only timer menu confirms one duration, shows the selection and cancels with Off', async () => {
  const { engine, publish } = setup({ touchscreen: false });
  const clock = { position: 25, duration: 90 };
  const set = jest.fn(minutes => publish({ sleep: minutes ? { minutes, deadline: Date.now() + minutes * 60000 } : null }));
  Object.assign(engine, { subscribeClock: () => () => {}, getClock: () => clock, sleep: { set } });
  await render(<App />);
  await rotate(3);
  await select();
  await key('Switch to seek', 'longpress');
  await rotate(3);
  await select();
  await rotate(4);
  await select();
  expect(set).toHaveBeenCalledWith(30);
  expect(screen.getByText('Playback Options')).toBeOnTheScreen();
  await select();
  expect(screen.getByRole('radio', { name: '30 minutes', checked: true })).toBeOnTheScreen();
  await key('Menu');
  expect(set).toHaveBeenCalledTimes(1);
  await select();
  await select();
  expect(set).toHaveBeenLastCalledWith(0);
});

test.each(['Recently Played', 'Most Played'])('%s keeps a stable selected ID and queues the current displayed order', async page => {
  let rows = [{ trackId: 'B', plays: 3 }, { trackId: 'A', plays: 1 }];
  const history = jest.fn(async () => rows);
  const { engine, update } = setup({}, { history });
  const clock = { position: 1, duration: 80 };
  Object.assign(engine, { subscribeClock: () => () => {}, getClock: () => clock });
  await render(<App />);
  await tap('Music');
  await tap(page);
  expect(await screen.findByText('Song B')).toBeOnTheScreen();
  if (page === 'Most Played') {
    expect(screen.getByText('3 plays')).toBeOnTheScreen();
    expect(screen.getByText('1 play')).toBeOnTheScreen();
  }
  await rotate(1);
  rows = [{ trackId: 'A', plays: 4 }, { trackId: 'B', plays: 3 }];
  await update({ historyRevision: 1 });
  expect(screen.getByRole('button', { name: 'Song A', selected: true })).toBeOnTheScreen();
  expect(engine.select).not.toHaveBeenCalled();
  await key('Select highlighted item', 'longpress');
  expect(screen.getByText('Edit Song')).toBeOnTheScreen();
  await key('Menu');
  await select();
  expect(engine.select).toHaveBeenCalledWith(['A', 'B'], 'A', undefined, page.toLowerCase());
});

test('wheel-only history clearing requires a separate confirmation and Cancel is the default', async () => {
  const { engine } = setup({ touchscreen: false });
  const clear = jest.fn(async () => {});
  Object.assign(engine, { history: { clear } });
  await render(<App />);
  await rotate(6);
  expect(screen.getByRole('button', { name: 'Settings', selected: true })).toBeOnTheScreen();
  await select();
  await rotate(8);
  await select();
  expect(screen.getByText('Listening History')).toBeOnTheScreen();
  for (const scope of ['recent', 'counts', 'all']) {
    await select();
    await select();
    expect(clear).not.toHaveBeenCalled();
    await select();
    await rotate(1);
    await select();
    expect(clear).toHaveBeenCalledWith(scope);
    clear.mockClear();
    await rotate(1);
  }
});

test('history lists start empty and MENU returns to Music', async () => {
  setup({ touchscreen: false }, { history: async () => [] });
  await render(<App />);
  await select();
  await rotate(4);
  await select();
  expect(await screen.findByText('No recently played songs')).toBeOnTheScreen();
  await key('Menu');
  await rotate(1);
  await select();
  expect(await screen.findByText('No most played songs yet')).toBeOnTheScreen();
  await key('Menu');
  expect(screen.getByText('Music')).toBeOnTheScreen();
});

test('wheel-only Snake isolates steering, preserves the queue and pauses on interruptions', async () => {
  const { AppState } = require('react-native');
  const { snakeStore } = require('../src/games/snake');
  const db = { save: jest.fn(async () => {}) };
  const { engine, update } = setup({ touchscreen: false, gameSounds: false, gameHaptics: false }, db);
  const state = AppState.currentState;
  AppState.currentState = 'active';
  const listen = jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  engine.native = { playing: true };
  const queue = engine.getState().order;
  const store = snakeStore(db);
  const session = useLibrary.getMockImplementation();
  useLibrary.mockImplementation(function useGameLibrary() {
    const library = session();
    library.session.snake = store;
    return library;
  });
  try {
    await render(<App />);
    await rotate(5);
    await select();
    await select();
    expect(screen.queryByText('Resume Game')).toBeNull();
    await select();
    expect(screen.getByTestId('display-glass').props.pointerEvents).toBe('none');
    expect(screen.getByText('Press center to start')).toBeOnTheScreen();
    const center = () => key('Start or select');
    await center();
    expect(mockWheel.steering).toBe(true);
    await rotate(3);
    for (const label of ['Up', 'Left', 'Right', 'Down']) await key(label);
    expect(engine.toggle).not.toHaveBeenCalled();
    await update({ current: 'A' });
    expect(screen.getByTestId('snake-board')).toBeOnTheScreen();
    await key('Pause Snake');
    expect(mockWheel.steering).toBe(false);
    await rotate(4);
    await center();
    expect(engine.toggle).toHaveBeenCalledTimes(1);
    await update({ playing: false });
    expect(screen.getByText('Resume Music')).toBeOnTheScreen();
    await center();
    expect(engine.toggle).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Paused')).toBeOnTheScreen();
    await rotate(-4);
    await center();
    expect(engine.skip).not.toHaveBeenCalled();
    expect(engine.select).not.toHaveBeenCalled();
    expect(engine.getState().order).toBe(queue);
    const event = listen.mock.calls.filter(([type]) => type === 'change').at(-1)[1];
    await act(async () => event('background'));
    await act(async () => event('active'));
    expect(screen.getByText('Paused')).toBeOnTheScreen();
    expect(store.session.phase).toBe('paused');
    await center();
    await key('Up', 'longpress');
    await rotate(1);
    await center();
    expect(screen.getByText('Restart game?')).toBeOnTheScreen();
    await center();
    await rotate(3);
    await center();
    expect(screen.getByText('Resume Game')).toBeOnTheScreen();
    await select();
    expect(screen.getByText('Replace saved game?')).toBeOnTheScreen();
    await center();
    await rotate(1);
    await select();
    expect(screen.getByText('Paused')).toBeOnTheScreen();
  } finally { listen.mockRestore(); AppState.currentState = state; }
});

test('game settings change independently from wheel click and music levels', async () => {
  const { engine } = setup();
  await render(<App />);
  await tap('Settings');
  await rotate(12);
  await select();
  await tap('Game Haptics');
  await rotate(-1);
  await select();
  await rotate(3);
  expect(screen.getByRole('adjustable', { name: 'Game Sound Volume', value: { now: 60 } })).toBeOnTheScreen();
  await key('Menu');
  await tap('Game Sounds');
  expect(screen.getByRole('adjustable', { name: 'Game Sound Volume', disabled: true })).toBeOnTheScreen();
  await key('Menu');
  expect(screen.getByRole('adjustable', { name: 'Wheel sound volume', value: { now: 100 } })).toBeOnTheScreen();
  expect(engine.toggle).not.toHaveBeenCalled();
});

test('MENU tap, hold and continuous ring gestures are mutually exclusive during play', async () => {
  const { AppState } = require('react-native');
  const { snakeStore, newGame } = require('../src/games/snake');
  const { engine } = setup({ gameSounds: false, gameHaptics: false, touchscreen: false });
  const store = snakeStore({ save: async () => {} }, {
    session: { ...newGame({ mode: 'Wrap' }, () => 0), phase: 'paused' },
  });
  const original = useLibrary.getMockImplementation();
  useLibrary.mockImplementation(function useGameLibrary() {
    const library = original();
    library.session.snake = store;
    return library;
  });
  const state = AppState.currentState;
  const remove = jest.fn();
  const listen = jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove }));
  AppState.currentState = 'active';
  jest.useFakeTimers();
  try {
    await render(<App />);
    await rotate(5);
    await select();
    await select();
    await rotate(1);
    await select();
    expect(screen.queryByText('Pause Music')).toBeNull();
    expect(screen.queryByText('Resume Music')).toBeNull();
    const press = () => key('Start or select');
    const advance = ms => act(async () => jest.advanceTimersByTime(ms));
    const radius = mockWheel.diameter / 2;
    const contact = (x, y) => ({ numberOfTouches: 1, changedTouches: [{ x: (1 + x) * radius, y: (1 + y) * radius }] });
    const top = contact(0, -0.7);
    await press();
    await act(async () => mockWheelPan.onTouchesDown(top));
    await advance(600);
    await act(async () => mockWheelPan.onTouchesUp(top));
    expect(screen.getByText('Paused')).toBeOnTheScreen();
    expect(store.session.direction).toBe(1);
    expect(store.session.body[0]).toBe(129);
    await press();
    await act(async () => {
      mockWheelPan.onTouchesDown(top);
      mockWheelPan.onTouchesUp(top);
    });
    await advance(230);
    await key('Pause Snake');
    expect(store.session.direction).toBe(0);
    await press();
    await act(async () => {
      mockWheelPan.onTouchesDown(contact(-0.7, 0));
      mockWheelPan.onTouchesMove(contact(-0.7, 0.03));
      mockWheelPan.onTouchesMove(contact(0, 0.7));
      mockWheelPan.onTouchesUp(contact(0, 0.7));
    });
    await advance(460);
    await key('Pause Snake');
    expect(store.session.body.slice(0, 3)).toEqual([128, 108, 109]);
    expect(engine.toggle).not.toHaveBeenCalled();
    expect(engine.skip).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Previous track' })).toBeOnTheScreen();
    await rotate(3);
    await press();
    expect(remove).toHaveBeenCalled();
    const saved = store.session;
    await rotate(3);
    await select();
    expect(screen.getByText('Classic Grid')).toBeOnTheScreen();
    await select();
    expect(screen.getByRole('button', { name: 'Movement Style', value: { text: 'Classic Grid' } })).toBeOnTheScreen();
    await rotate(-3);
    await select();
    expect(screen.getByText('Paused')).toBeOnTheScreen();
    expect(store.session).toEqual(saved);
    await press();
    await advance(230);
    await key('Pause Snake');
    expect(store.session.body[0]).toBe(148);
  } finally {
    listen.mockRestore();
    AppState.currentState = state;
    jest.useRealTimers();
  }
});
