import { jest } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { DatabaseSync } from 'node:sqlite';
import { Alert } from 'react-native';
import { openDatabaseAsync } from 'expo-sqlite';
import { chooseFolder, accessFolder } from '../src/library/folderAccess';
import { useLibrary } from '../src/store/useLibrary';
import { adapter } from './sqlite';

// Exercise the real store, scanner and repository against a controlled provider.
jest.mock('expo', () => ({ isRunningInExpoGo: () => true }));
jest.mock('expo-audio', () => ({ setAudioModeAsync: jest.fn() }));
jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
jest.mock('../src/library/folderAccess', () => ({ chooseFolder: jest.fn(), accessFolder: jest.fn() }));
jest.mock('../src/library/files', () => ({
  reconcile: async db => ({ tracks: await db.tracks() }),
  async ingestSource(file, db) {
    const track = { id: 'a', title: 'Song', originalName: 'a.mp3', filename: 'a.mp3',
      artist: 'Artist', album: 'Album', genre: 'Pop', size: 1, importedAt: 1 };
    await db.add(track, null, file);
    return { track };
  },
}));

test('scan publishes early, permits playlist edits and keeps committed discoveries on cancellation', async () => {
  const sql = new DatabaseSync(':memory:');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  openDatabaseAsync.mockResolvedValue({ ...adapter(sql), closeAsync: async () => {} });
  const folder = { uri: 'root', name: 'Music' };
  chooseFolder.mockResolvedValueOnce(null).mockResolvedValueOnce(folder);
  let finish;
  const blocked = new Promise(resolve => { finish = resolve; });
  accessFolder.mockReturnValue({
    root: 'root',
    async list(uri) {
      if (uri === 'nested') return blocked;
      return [{ name: 'a.mp3', uri: 'a' }, { directory: true, uri: 'nested' }];
    },
  });
  const { result, unmount } = await renderHook(() => useLibrary());
  try {
    await waitFor(() => expect(result.current.session).toBeTruthy());
    await act(async () => { await result.current.musicFolder.select(); });
    expect(result.current.musicFolder.folder).toBeNull();
    expect(result.current.session.settings.touchSetup).toBe(false);
    let scan;
    await act(async () => { scan = result.current.musicFolder.select(); });
    await waitFor(() => expect(result.current.session.catalog.songs).toHaveLength(1));
    expect(result.current.musicFolder.job.initial).toBe(true);
    expect(result.current.session.settings).toMatchObject({ welcomed: true, touchSetup: true });
    await act(async () => { await result.current.change('create', { name: 'Mix', trackId: 'a' }); });
    await act(async () => { await result.current.change('add', { id: 1, trackId: 'a' }); });
    await act(async () => {
      result.current.musicFolder.rescan();
      finish([]);
      await scan;
    });
    expect(result.current.musicFolder.folder.status).toBe('cancelled');
    expect(result.current.musicFolder.job).toBeNull();
    expect(result.current.session.lists.map(list => list.ids)).toEqual([['a'], ['a']]);
    expect(await result.current.session.db.tracks()).toHaveLength(1);
  } finally {
    finish([]);
    await unmount();
    alert.mockRestore();
    sql.close();
  }
});

test('wheel volume defaults to full and persists independently of the switch', async () => {
  const sql = new DatabaseSync(':memory:');
  openDatabaseAsync.mockResolvedValue({ ...adapter(sql), closeAsync: async () => {} });
  const first = await renderHook(() => useLibrary());
  await waitFor(() => expect(first.result.current.session?.settings.wheelVolume).toBe(100));
  await act(async () => first.result.current.configure({ wheelVolume: 30 }, false));
  expect(first.result.current.session.settings.wheelVolume).toBe(30);
  expect(await first.result.current.session.db.read('settings')).toBeFalsy();
  await act(async () => first.result.current.configure({ wheelVolume: 30 }));
  await act(async () => first.result.current.configure({ wheelVolume: 70, wheelSound: false }));
  expect(await first.result.current.session.db.read('settings')).toMatchObject({ wheelVolume: 70, wheelSound: false });
  await first.unmount();
  const second = await renderHook(() => useLibrary());
  await waitFor(() => expect(second.result.current.session?.settings).toMatchObject({ wheelVolume: 70, wheelSound: false }));
  await second.unmount();
  sql.close();
});

test('upgrade defaults to touch, interrupted setup and a confirmed wheel-only choice survive restarts', async () => {
  const sql = new DatabaseSync(':memory:');
  openDatabaseAsync.mockResolvedValue({ ...adapter(sql), closeAsync: async () => {} });
  async function boot() {
    const view = await renderHook(() => useLibrary());
    await waitFor(() => expect(view.result.current.session).toBeTruthy());
    return view;
  }
  const old = await boot();
  await old.result.current.session.db.save('settings', { welcomed: true, theme: 'Retro' });
  await old.unmount();
  const upgraded = await boot();
  expect(upgraded.result.current.session.settings).toMatchObject({ touchscreen: true, touchSetup: false, theme: 'Retro' });
  await upgraded.result.current.session.db.save('settings', { welcomed: true, touchSetup: true });
  await upgraded.unmount();
  const pending = await boot();
  expect(pending.result.current.session.settings.touchSetup).toBe(true);
  await act(async () => pending.result.current.configure({ touchscreen: false, touchSetup: false }));
  await act(async () => pending.result.current.configure({ theme: 'Midnight' }));
  await pending.result.current.session.db.read('settings');
  await pending.unmount();
  const restored = await boot();
  expect(restored.result.current.session.settings).toMatchObject({ touchscreen: false, touchSetup: false, theme: 'Midnight' });
  await restored.unmount();
  sql.close();
});
