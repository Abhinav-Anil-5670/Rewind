import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { accessFolder, chooseFolder, releaseFolder } from '../library/folderAccess';
import { scanFolder } from '../library/scanFolder';
import { ingestSource, resolve } from '../library/files';

function describe(result) {
  const counts = result.checked + ' checked · ' + result.added + ' new · ' + result.duplicates +
    ' matched · ' + result.unchanged + ' unchanged · ' + result.failed + ' failed';
  if (result.status === 'cancelled') return 'Stopped. Completed additions were kept.\n' + counts;
  if (result.status === 'partial') return 'Incomplete scan. Missing paths were kept.\n' + counts;
  return result.checked ? counts : 'No supported audio found. Add local music or choose another folder.';
}

export function useMusicFolder({ session, busyRef, replaceCatalog, configure }) {
  const [job, setJob] = useState(null);
  const [folder, setFolder] = useState(null);
  const active = useRef(null);
  const latest = useRef(null);
  const db = session?.db;
  const engine = session?.engine;
  const run = useCallback(async (select, automatic = false) => {
    if (!db || engine.closed || busyRef.current) return;
    busyRef.current = true;
    const initial = select && !session.settings.welcomed;
    const task = { cancelled: false };
    active.current = task;
    const cancelled = () => task.cancelled || engine.closed;
    try {
      let target = await db.read('musicFolder');
      if (select) {
        const picked = await chooseFolder();
        if (!picked || cancelled()) return;
        const previous = new Set(target?.previous ?? []);
        if (target?.uri?.startsWith('content://')) previous.add(target.uri);
        previous.delete(picked.uri);
        picked.previous = [...previous];
        await db.save('musicFolder', picked);
        target = picked;
        setFolder(picked);
        if (initial) {
          setJob({ checked: 0, added: 0, initial });
          configure({ welcomed: true, touchSetup: true });
        }
      }
      if (!target || cancelled()) return;
      const known = new Map(engine.catalog.byId);
      const publish = additions => {
        if (!engine.closed) replaceCatalog([...additions.reverse(), ...engine.catalog.tracks]);
      };
      const progress = ({ checked, added }) => setJob({ checked, added, initial });
      progress({ checked: 0, added: 0 });
      const result = await scanFolder({ ...accessFolder(target), db, known, ingest: ingestSource,
        cancelled, publish, progress });
      if (engine.closed) return;
      // Only a relink or reconciliation can change an existing playback locator.
      // Keep the already resolved covers on unchanged rows.
      if (result.reconciled || result.duplicates || result.replaced || result.failed) {
        const rows = await db.tracks();
        if (engine.closed) return;
        replaceCatalog(rows.map(row => {
          const old = engine.catalog.byId.get(row.id);
          return old && old.externalUri === row.externalUri && old.unavailable === row.unavailable &&
            old.manual === row.manual ? old : resolve(row);
        }));
      }
      const summary = describe(result);
      const saved = { ...target, status: result.status, summary, issues: result.issues, scannedAt: Date.now() };
      if (result.status === 'complete') {
        for (const uri of target.previous ?? []) await releaseFolder({ uri }).catch(() => {});
        saved.previous = [];
      }
      await db.save('musicFolder', saved);
      setFolder(saved);
      if (!automatic || (result.status === 'partial' && target.status !== 'partial')) {
        Alert.alert('Music Folder', [summary, ...result.issues.slice(0, 4)].join('\n'));
      }
    } catch {
      if (!engine.closed) Alert.alert('Music Folder', 'Unable to finish. Check folder access and free space, then choose the folder again in Settings.');
    } finally {
      active.current = null;
      busyRef.current = false;
      if (!engine.closed) setJob(null);
    }
  }, [db, engine, busyRef, configure, replaceCatalog, session]);

  useEffect(() => { latest.current = run; }, [run]);
  useEffect(() => {
    if (!db) return;
    let live = true;
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!live || active.current) return;
        if (busyRef.current) return schedule();
        await latest.current(false, true);
      }, 1000);
    };
    db.read('musicFolder').then(saved => {
      if (!live) return;
      setFolder(saved);
      if (saved) schedule();
    }).catch(() => { if (live) Alert.alert('Rewind', 'Choose the music folder again in Settings.'); });
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && !active.current) schedule();
      else clearTimeout(timer);
    });
    return () => {
      live = false;
      clearTimeout(timer);
      sub.remove();
      if (active.current) active.current.cancelled = true;
    };
  }, [busyRef, db]);

  return {
    folder, job,
    select: () => run(true),
    rescan: () => {
      if (active.current) active.current.cancelled = true;
      else return run(!folder);
    },
    details: () => Alert.alert(folder.name, [folder.summary || 'Ready to scan', ...(folder.issues ?? [])].join('\n')),
    reset: async () => {
      setFolder(null);
      for (const uri of folder?.previous ?? []) await releaseFolder({ uri }).catch(() => {});
      await releaseFolder(folder).catch(() => {});
    },
  };
}
