import { jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { useLibrary } from '../src/store/useLibrary';
import { buildCatalog } from '../src/library/catalog';
import App from '../App';

let mockSlider;
jest.mock('react-native-gesture-handler', () => {
  const gestures = jest.requireActual('react-native-gesture-handler');
  return {
    ...gestures,
    usePanGesture(config) {
      if (config.failOffsetY && config.disableReanimated) mockSlider = config;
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

function setup() {
  const catalog = buildCatalog(['A', 'B', 'C'].map(id => ({ id, artist: 'Artist', album: 'Album', title: 'Song ' + id })));
  let playback = { current: 'C', order: ['B', 'C'], playing: true };
  const listeners = new Set();
  const engine = { getState: () => playback, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); }, toggle: jest.fn(), skip: jest.fn(), select: jest.fn() };
  const playClick = jest.fn();
  useLibrary.mockImplementation(function useSession() {
    const [settings, set] = useState({ welcomed: true, theme: 'Silver', wheelSound: true, wheelVolume: 100 });
    return { session: { settings, catalog, engine, lists: [{ id: 1, name: 'Favorites', ids: ['B'] }] },
      playClick, configure: patch => set(prev => ({ ...prev, ...patch })) };
  });
  return { engine, playClick, update: patch => act(async () => {
    playback = { ...playback, ...patch };
    listeners.forEach(fn => fn());
  }) };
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
