import { snakeOptions, snakeStore } from '../games/snake';
import { gamePreferences } from '../games/preferences';
import { connectWidgets } from '../widgets/bridge';
import { wheelLevel } from '../audio/clicks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { useWheelSound } from '../audio/useWheelSound';
import { openDatabaseAsync } from 'expo-sqlite';
import { repository } from '../db/library';
import { Playback } from '../audio/engine';
import { buildCatalog } from '../library/catalog';
import { cleanFiles, importOne, pickMusic, reconcile, rescanOne, resolve } from '../library/files';
import { changeMembers } from '../library/collections';
import { restoreQueue } from '../audio/queue';
import { useMusicFolder } from './useMusicFolder';
import { finishes } from '../theme/finishes';

function message(text) {
  Alert.alert('Rewind', text);
}

function report(summary, issues, offset = 0) {
  const lines = issues.slice(offset, offset + 4);
  const buttons = [{ text: 'OK' }];
  if (offset + lines.length < issues.length) {
    buttons.push({ text: 'More', onPress: () => report(summary, issues, offset + 4) });
  }
  Alert.alert('Rewind', [summary, ...lines].join('\n'), buttons);
}

export function useLibrary() {
  const [session, setSession] = useState(null);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const playClick = useWheelSound(session?.settings.wheelSound, session?.settings.wheelVolume);
  const [scanProgress, setScanProgress] = useState(null);
  const scanning = useRef(false);
  const busy = useRef(false);
  const collectionBusy = useRef(false);
  const widgets = useRef(null);
  const cancelled = useRef(false);

  useEffect(() => {
    let active = true;
    let connection;
    let db;
    let engine;
    let subscription;
    async function boot() {
      connection = await openDatabaseAsync('rewind.db', { useNewConnection: true });
      db = await repository(connection);
      const { tracks, missing, cleanupFailed, unclaimed } = await reconcile(db);
      const lists = await db.lists();
      const saved = await db.read('settings');
      // A folder grant may have committed just before onboarding was interrupted.
      const hasFolder = !saved?.welcomed && !!(await db.read('musicFolder'));
      const catalog = buildCatalog(tracks);
      const settings = {
        ...gamePreferences(saved), ...snakeOptions(saved),
        touchscreen: saved?.touchscreen !== false,
        touchSetup: saved?.touchSetup === true || (hasFolder && !tracks.length && !saved),
        wheelVolume: wheelLevel(saved?.wheelVolume),
        wheelSound: saved?.wheelSound !== false,
        theme: Object.hasOwn(finishes, saved?.theme) ? saved.theme : 'Silver',
        haptics: saved?.haptics !== false, welcomed: saved?.welcomed === true || !!tracks.length || hasFolder,
      };
      const snake = snakeStore(db, await db.read('snake'), message);
      const snapshot = await db.read('playback');
      if (!active) return;
      engine = new Playback(db, catalog, snapshot, message);
      await engine.start();
      if (!active) return;
      if (AppState.currentState && AppState.currentState !== 'active') engine.setForeground(false);
      subscription = AppState.addEventListener('change', state => engine.setForeground(state === 'active'));
      widgets.current = connectWidgets(engine, settings.theme);
      setSession({ db, catalog, engine, settings, lists, snake });
      if (missing) message(`${missing} missing local file(s). Records kept. Rescan the folder or import the originals again.`);
      else if (unclaimed) message('Unindexed audio copies were kept. Import the originals to reconnect them.');
      else if (cleanupFailed) message('Some unused files could not be removed. Rewind will retry next launch.');
    }
    const booted = boot().catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      subscription?.remove();
      widgets.current?.close();
      widgets.current = null;
      engine?.close();
      booted.then(() => db ? db.close() : connection?.closeAsync()).catch(() => {});
    };
  }, [attempt]);

  useEffect(() => {
    widgets.current?.refresh(session?.settings.theme);
  }, [session?.settings.theme, session?.catalog]);

  const retry = useCallback(() => {
    setError(false);
    setAttempt(value => value + 1);
  }, []);

  function configure(patch, persist = true) {
    const settings = { ...session.settings, ...patch };
    setSession(previous => ({ ...previous, settings }));
    if (persist) session.db.save('settings', settings).catch(() => message('Could not save preferences. Check available storage.'));
  }

  function replaceCatalog(tracks) {
    const catalog = buildCatalog(tracks);
    session.engine.setCatalog(catalog);
    setSession(previous => ({ ...previous, catalog }));
  }

  const musicFolder = useMusicFolder({ session, busyRef: busy, replaceCatalog, configure });

  async function rescan() {
    if (scanning.current) {
      cancelled.current = true;
      return;
    }
    if (blocked()) return;
    const { catalog, db, engine } = session;
    const tracks = [...catalog.tracks];
    if (!tracks.length) return message('Import music before rescanning.');
    busy.current = scanning.current = true;
    cancelled.current = false;
    const issues = [];
    let checked = 0;
    let skipped = 0;
    let failed = 0;
    try {
      for (const [i, track] of tracks.entries()) {
        if (cancelled.current || engine.closed) break;
        setScanProgress((i + 1) + '/' + tracks.length);
        try {
          const result = await rescanOne(track, db);
          if (result.skipped) skipped++;
          else if (result.error) {
            failed++;
            issues.push(track.originalName + ' — ' + result.error);
          } else {
            tracks[i] = result.track;
            checked++;
            if (result.warnings.length) issues.push(track.originalName + ' — ' + result.warnings.join(', '));
          }
        } catch {
          failed++;
          issues.push(track.originalName + ' — Check the local copy and free space, then retry.');
        }
        if (i % 8 === 7) await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (engine.closed) return;
      if (checked) replaceCatalog(tracks);
      report((cancelled.current ? 'Stopped. ' : '') + checked + ' checked · ' + skipped + ' skipped · ' + failed + ' failed', issues);
    } finally {
      busy.current = scanning.current = false;
      setScanProgress(null);
    }
  }

  function blocked() {
    if (scanning.current) message('Wait for the metadata scan or stop it in Settings before changing your library.');
    if (musicFolder.job) message('Wait for the folder scan or stop it in Settings before changing these files.');
    return busy.current;
  }

  async function importMusic() {
    if (blocked()) return;
    busy.current = true;
    cancelled.current = false;
    setProgress({ picking: true });
    const added = [];
    const errors = [];
    const warnings = [];
    let duplicates = 0;
    let pinned = 0;
    let restored = 0;
    try {
      const result = await pickMusic();
      if (result.canceled) {
        message('Import cancelled. No files were added.');
        return;
      }
      const known = new Map(session.catalog.byId);
      for (const [i, asset] of result.assets.entries()) {
        if (cancelled.current || session.engine.closed) break;
        setProgress({ name: asset.name, number: i + 1, total: result.assets.length });
        try {
          const item = await importOne(asset, session.db, known);
          if (item.track) added.unshift(item.track);
          if (item.warnings?.length) warnings.push(asset.name + ' — ' + item.warnings.join(', '));
          if (item.duplicate) duplicates++;
          if (item.pinned) pinned++;
          if (item.restored) restored++;
          if (item.error) errors.push(asset.name + ' — ' + item.error);
        } catch {
          errors.push(asset.name + ' — Could not save. Check storage and file access.');
        }
      }
      if (session.engine.closed) return;
      if (added.length || restored || duplicates || pinned) {
        replaceCatalog((await session.db.tracks()).map(resolve));
        if (!session.settings.welcomed) configure({ welcomed: true, touchSetup: true });
      }
      const summary = [cancelled.current && 'Stopped after the current file.',
        `${added.length} imported · ${duplicates} duplicate${duplicates === 1 ? '' : 's'} · ${errors.length} failed`,
        pinned && `${pinned} folder song(s) saved independently.`,
        restored && `${restored} missing file(s) restored.`];
      report(summary.filter(Boolean).join('\n'), [...errors, ...warnings]);
    } catch {
      message('Unable to open the file picker. Choose an audio file stored on this device.');
    } finally {
      busy.current = false;
      setProgress(null);
    }
  }

  async function change(action, { id, name, trackId, tags } = {}) {
    // Membership writes share the serialized repository but never touch staged files.
    const lock = musicFolder.job && action !== 'edit' && action !== 'reset' ? collectionBusy : busy;
    if (collectionBusy.current || (lock === busy && blocked())) return false;
    lock.current = true;
    const { db, catalog, engine, lists } = session;
    try {
      if (action === 'edit') {
        await db.edit(trackId, tags);
        replaceCatalog(catalog.tracks.map(t => t.id === trackId ? { ...t, ...tags } : t));
        return true;
      }
      if (action === 'reset') {
        engine.detach();
        engine.update({ playing: false, loading: false });
        await db.reset();
        await musicFolder.reset();
        replaceCatalog([]);
        engine.load(restoreQueue(null, new Map()), false);
        setSession(previous => ({ ...previous, lists: [{ id: 1, name: 'Favorites', ids: [] }],
          snake: snakeStore(db, null, message),
          settings: { ...gamePreferences(), ...snakeOptions(), theme: 'Silver', haptics: true, welcomed: false, touchscreen: true, touchSetup: false, wheelSound: true, wheelVolume: 100 } }));
        let failed = false;
        for (const track of catalog.tracks) {
          try { await cleanFiles(track, db); } catch { failed = true; }
        }
        if (failed) message('Some file cleanup will retry on the next launch.');
        return true;
      }
      if (action === 'create') await db.createList(name, trackId);
      else if (action === 'rename') await db.renameList(id, name);
      else if (action === 'deleteList') await db.deleteList(id);
      else {
        const list = lists.find(item => item.id === id);
        const ids = changeMembers(list.ids, trackId, action);
        if (ids === list.ids) return false;
        await db.members(id, ids);
      }
      const updated = await db.lists();
      setSession(previous => ({ ...previous, lists: updated }));
      return true;
    } catch {
      message('Could not save the change. Check storage and try again.');
      return false;
    } finally { lock.current = false; }
  }

  async function remove(track, onRemoved) {
    if (blocked()) return;
    busy.current = true;
    try {
      await session.db.remove([track.id]);
      if (session.engine.state.order.includes(track.id)) session.engine.edit(track.id, 'remove');
      replaceCatalog(session.catalog.tracks.filter(t => t.id !== track.id));
      setSession(previous => ({ ...previous, lists: previous.lists.map(list => ({
        ...list, ids: list.ids.filter(id => id !== track.id),
      })) }));
      onRemoved();
      try { await cleanFiles(track, session.db); } catch { message('Removed from the library. File cleanup will retry at launch.'); }
    } catch { message('Could not remove this track. Please try again.'); }
    finally { busy.current = false; }
  }

  const cancelImport = useCallback(() => { cancelled.current = true; }, []);
  return { session, musicFolder, error, retry, progress, playClick, rescan, scanProgress, configure, importMusic, remove, change, cancelImport };
}
