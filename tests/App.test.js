import { fireEvent, render, screen } from '@testing-library/react-native';
import { jest } from '@jest/globals';
import { useState } from 'react';
import { buildCatalog } from '../src/library/catalog';
import { restoreQueue } from '../src/audio/queue';
import { useLibrary } from '../src/store/useLibrary';
import App from '../App';

// Only the storage boundary is substituted for component tests. No audio or time is generated.
jest.mock('../src/store/useLibrary', () => ({ useLibrary: jest.fn() }));

const button = name => screen.getByRole('button', { name });
const tap = async name => fireEvent.press(button(name));
const heading = name => screen.getByRole('header', { name });

function setup(tracks = [], welcomed = true, rescan = jest.fn(), musicFolder = {}) {
  const catalog = buildCatalog(tracks);
  const playback = restoreQueue(null, catalog.byId);
  const engine = { getState: () => playback, subscribe: () => () => {} };
  const importMusic = jest.fn();
  useLibrary.mockImplementation(function useTestLibrary() {
    const [settings, setSettings] = useState({ welcomed, theme: 'Silver', haptics: false });
    return {
      session: { catalog, engine, settings, lists: [{ id: 1, name: 'Favorites', ids: [] }] }, importMusic, rescan, musicFolder,
      configure: patch => setSettings(previous => ({ ...previous, ...patch })),
    };
  });
  return importMusic;
}

const sample = [
  { id: 'a', title: 'Track A', album: 'First', artist: 'Test Artist', genre: 'Jazz' },
  { id: 'b', title: 'Track B', album: 'Second', artist: 'Test Artist', genre: 'Jazz' },
];

test('folder selection is primary on Welcome and existing users can change and rescan in Settings', async () => {
  const music = { select: jest.fn(), rescan: jest.fn() };
  setup([], false, undefined, music);
  await render(<App />);
  expect(screen.getByRole('button', { name: 'Choose Music Folder', selected: true })).toBeOnTheScreen();
  await tap('Choose Music Folder');
  expect(music.select).toHaveBeenCalledTimes(1);
  music.folder = { name: 'Recordings' };
  await tap('Skip for now');
  await tap('Settings');
  await tap('Change Music Folder');
  await tap('Rescan Library');
  expect(music.select).toHaveBeenCalledTimes(2);
  expect(music.rescan).toHaveBeenCalledTimes(1);
});

test('first launch explains offline storage and can skip to an empty library', async () => {
  const pick = setup([], false);
  await render(<App />);
  expect(heading('Welcome')).toBeOnTheScreen();
  await tap('Skip for now');
  expect(heading('Main Menu')).toBeOnTheScreen();
  await tap('Music');
  await tap('All Songs');
  expect(screen.getByText('Your library is empty')).toBeOnTheScreen();
  await tap('Import Music');
  expect(pick).toHaveBeenCalledTimes(1);
});

test('empty Now Playing and Cover Flow link back to Import Music', async () => {
  const pick = setup();
  await render(<App />);
  for (const name of ['Now Playing', 'Cover Flow']) {
    await tap(name);
    await tap('Import Music');
    await tap('Back');
  }
  expect(pick).toHaveBeenCalledTimes(2);
});

test('artist and album browsing uses library records and restores selection', async () => {
  setup(sample);
  await render(<App />);
  for (const name of ['Music', 'Artists', 'Test Artist', 'Second']) await tap(name);
  expect(button('Track B')).toBeOnTheScreen();
  await tap('Back');
  expect(screen.getByRole('button', { name: 'Second', selected: true })).toBeOnTheScreen();
});

test('Cover Flow opens imported albums and returns to the same cover', async () => {
  setup(sample);
  await render(<App />);
  await tap('Cover Flow');
  await tap('Next album');
  await tap('Open Second');
  expect(heading('Second')).toBeOnTheScreen();
  await tap('Back');
  expect(button('Open Second')).toBeOnTheScreen();
});

test('switches finishes and toggles wheel feedback', async () => {
  setup();
  await render(<App />);
  await tap('Settings');
  await tap('Appearance');
  for (const name of ['Midnight', 'Retro', 'Silver']) {
    await fireEvent.press(screen.getByRole('radio', { name }));
    expect(screen.getByRole('radio', { name, checked: true })).toBeOnTheScreen();
  }
  await tap('Back');
  await tap('Wheel haptics');
  expect(screen.getByRole('button', { name: 'Wheel haptics', value: { text: 'On' } })).toBeOnTheScreen();
});

test('search updates results, clears a miss and keeps keyboard-independent track options', async () => {
  setup(sample);
  await render(<App />);
  await tap('Music');
  await tap('Search');
  const input = screen.getByLabelText('Search music');
  await fireEvent.changeText(input, 'sECoND');
  expect(button('Track B')).toBeOnTheScreen();
  expect(screen.queryByText('Track A')).toBeNull();
  await fireEvent.changeText(input, 'absent');
  expect(screen.getByText('No matching songs')).toBeOnTheScreen();
  await tap('Clear');
  await fireEvent(button('Track A'), 'longPress');
  expect(button('Edit Song')).toBeOnTheScreen();
  await tap('Edit Song');
  await fireEvent.changeText(screen.getByLabelText('Track number'), '-1');
  await tap('Save');
  expect(screen.getByText(/Use a track number/)).toBeOnTheScreen();
  await tap('Cancel');
  expect(heading('Track A')).toBeOnTheScreen();
});

test('playlist editor rejects blank names and cancels without a write', async () => {
  setup(sample);
  await render(<App />);
  await tap('Playlists');
  await tap('New Playlist');
  await fireEvent.changeText(screen.getByLabelText('Playlist name'), '  ');
  await tap('Save');
  expect(screen.getByText(/Enter a playlist name/)).toBeOnTheScreen();
  await tap('Cancel');
  expect(heading('Playlists')).toBeOnTheScreen();
});

test('Favorites only exposes membership actions and has no delete or rename controls', async () => {
  setup(sample);
  await render(<App />);
  await tap('Playlists');
  await tap('Favorites');
  expect(screen.queryByText('Rename Playlist')).toBeNull();
  expect(screen.queryByText('Delete Playlist…')).toBeNull();
  await tap('Add Songs');
  expect(screen.getByRole('checkbox', { name: 'Track A', checked: false })).toBeOnTheScreen();
  expect(screen.getByRole('checkbox', { name: 'Track B', checked: false })).toBeOnTheScreen();
});

test('a failed library open offers retry and no inactive library controls', async () => {
  const retry = jest.fn();
  useLibrary.mockReturnValue({ error: true, retry });
  await render(<App />);
  expect(screen.getByText('Could not open library')).toBeOnTheScreen();
  expect(screen.queryByText('Music')).toBeNull();
  await tap('Try again');
  expect(retry).toHaveBeenCalledTimes(1);
});

test('Settings dispatches Rescan Metadata without invoking the picker', async () => {
  const rescan = jest.fn();
  const pick = setup(sample, true, rescan);
  await render(<App />);
  await tap('Settings');
  const list = screen.getByTestId('menu-list');
  const layout = { width: 320, height: 220 };
  await fireEvent(list, 'layout', { nativeEvent: { layout } });
  await fireEvent(list, 'contentSizeChange', 320, 572);
  await fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 352 },
    contentSize: { width: 320, height: 572 }, layoutMeasurement: layout } });
  await fireEvent.press(await screen.findByRole('button', { name: 'Rescan Metadata' }));
  expect(rescan).toHaveBeenCalledTimes(1);
  expect(pick).not.toHaveBeenCalled();
});

test('wheel track options and direct lyrics both return to Now Playing and follow seeks', async () => {
  const catalog = buildCatalog(sample);
  const playback = { ...restoreQueue({ original: ['a'], current: 'a' }, catalog.byId), playing: true };
  let clock = { position: 1, duration: 30 };
  const listeners = new Set();
  const engine = {
    getState: () => playback, subscribe: () => () => {}, getClock: () => clock,
    subscribeClock: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    seek: position => { clock = { ...clock, position }; listeners.forEach(fn => fn()); },
  };
  const db = {
    embedded: async () => ({ lyrics: [{ text: '[00:00]Alpha\n[00:05]Beta' }] }),
    lyricSettings: async () => null,
  };
  useLibrary.mockReturnValue({ session: { catalog, engine, db, lists: [], settings: { welcomed: true, theme: 'Retro' } } });
  await render(<App />);
  await tap('Now Playing');
  await tap('Show Lyrics');
  expect(await screen.findByText('Alpha')).toBeSelected();
  await fireEvent(screen.getByLabelText('Seek in track'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(screen.getByText('Beta')).toBeSelected();
  await fireEvent(button('Menu'), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
  expect(heading('Now Playing')).toBeOnTheScreen();
  await fireEvent(button('Switch to seek'), 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
  await tap('Show Lyrics');
  expect(await screen.findByText('Beta')).toBeOnTheScreen();
  await fireEvent(button('Menu'), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
  expect(heading('Now Playing')).toBeOnTheScreen();
  expect(clock.position).toBe(6);
  expect(listeners.size).toBe(1);
});

test('library lists scroll without a persistent scrollbar', async () => {
  setup(sample);
  await render(<App />);
  await tap('Music');
  await tap('All Songs');
  const list = screen.getByTestId('menu-list');
  expect(list.props.showsVerticalScrollIndicator).toBe(false);
  expect(list.props.showsHorizontalScrollIndicator).toBe(false);
  expect(list.props.persistentScrollbar).toBeFalsy();
  expect(list.props.scrollEnabled).not.toBe(false);
});

test('Music touch navigation opens Recently Added directly after All Songs', async () => {
  setup(sample);
  await render(<App />);
  await tap('Music');
  expect(screen.queryByText('Genres')).toBeNull();
  await tap('Recently Added');
  expect(heading('Recently Added')).toBeOnTheScreen();
  expect(button('Track A')).toBeOnTheScreen();
});

test('Settings renders bundled licensing text and returns to the offline notices list', async () => {
  setup();
  await render(<App />);
  await tap('Settings');
  const list = screen.getByTestId('menu-list');
  const layout = { width: 320, height: 220 };
  await fireEvent(list, 'layout', { nativeEvent: { layout } });
  await fireEvent(list, 'contentSizeChange', 320, 704);
  await fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 484 },
    contentSize: { width: 320, height: 704 }, layoutMeasurement: layout } });
  await fireEvent.press(await screen.findByRole('button', { name: 'Third-party notices' }));
  await tap('Android native libraries');
  expect(screen.getByText(/Independent JPEG Group/)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Done'));
  expect(heading('Third-party notices')).toBeOnTheScreen();
});
