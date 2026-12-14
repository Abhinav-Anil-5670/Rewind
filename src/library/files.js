import { Platform } from 'react-native';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { getDocumentAsync } from 'expo-document-picker';
import { extractMetadata } from './tags';
import { defaults } from './metadata';
import { owned, recoveryPlan } from './recovery';

const folder = new Directory(Paths.document, 'rewind-v1');

function localFile(name) {
  if (!owned.test(name)) throw new Error('Invalid library path.');
  return new File(folder, name);
}

export function available(track) {
  if (!track || track.unavailable) return false;
  try {
    return track.externalUri ? new File(track.externalUri).exists : localFile(track.filename).exists;
  } catch { return false; }
}

const coverName = name => owned.test(name) && /\.(jpg|png|webp)$/.test(name);

export function resolve(track) {
  if (!track.externalUri && !localFile(track.filename).exists) track = { ...track, unavailable: 1 };
  const image = coverName(track.artwork) ? localFile(track.artwork) : null;
  const artSize = image?.exists ? image.size : 0;
  const cover = artSize ? { uri: image.uri } : null;
  return { ...track, uri: track.externalUri || localFile(track.filename).uri, cover, artSize };
}

export async function cleanFiles(track, db) {
  const shared = track.artwork && await db.artworkUsed(track.artwork);
  for (const name of [!track.externalUri && track.filename, !shared && coverName(track.artwork) && track.artwork]) {
    if (name && localFile(name).exists) localFile(name).delete();
  }
}

// A remount can overlap an unfinished copy or cleanup from the previous
// session. Never let startup reconciliation race the shared staging path.
let fileWork = Promise.resolve();
function serialized(task) {
  const result = fileWork.then(task);
  fileWork = result.catch(() => {});
  return result;
}

export const reconcile = db => serialized(() => scan(db));
export const importOne = (asset, db, known) => serialized(() => copyOne(asset, db, known));

async function scan(db) {
  folder.create({ intermediates: true, idempotent: true });
  const stored = await db.tracks();
  const files = folder.list().filter(file => file instanceof File);
  const names = files.map(file => file.name);
  const { missing } = recoveryPlan(stored, names);
  const absent = new Set(missing);
  const retired = new Set((await db.retired()).map(row => row.name));
  const { unused, unclaimed } = recoveryPlan(stored, names, retired);
  let cleanupFailed = false;
  for (const file of files) {
    if (unused.has(file.name)) {
      try { file.delete(); } catch { cleanupFailed = true; }
    }
  }
  if (retired.size && !cleanupFailed) await db.clearRetired();
  return { tracks: stored.map(t => resolve(absent.has(t.id) ? { ...t, unavailable: 1 } : t)), missing: missing.length, cleanupFailed, unclaimed: unclaimed.length };
}

async function inspect(file) {
  const handle = file.open(FileMode.ReadOnly);
  try {
    return await extractMetadata(handle, file.size);
  } finally {
    handle.close();
  }
}

// Legacy imports may predate the embedded metadata table.
export async function readEmbedded(track) {
  const file = track.externalUri ? new File(track.externalUri) : localFile(track.filename);
  return (await inspect(file)).lyrics;
}

function discard(file) {
  try { if (file.exists) file.delete(); } catch { /* Startup retries staging cleanup. */ }
}

// Stage a complete image before publishing it under the SHA-256 of its bytes.
// Both the database and file cleanup can then safely share one cover across tracks.
async function saveArtwork(result, created) {
  if (!result.art) return null;
  const pending = new File(folder, 'pending.art');
  try {
    discard(pending);
    pending.create();
    const { bytes, ext } = result.art;
    await pending.write(bytes.slice());
    if (pending.size !== bytes.length) throw new Error('Incomplete artwork');
    const hash = await pending.digest('SHA-256');
    const name = hash + '.' + ext;
    const target = localFile(name);
    if (target.exists) {
      if (await target.digest('SHA-256') === hash) return name;
      // Repair an incomplete cache copy from the embedded source.
      target.delete();
    } else created.push(target);
    await pending.move(target);
    return name;
  } catch {
    result.warnings.push('Cannot save artwork. Check free space and rescan.');
    return null;
  } finally {
    discard(new File(folder, 'pending.art'));
  }
}

export const rescanOne = (track, db) => serialized(async () => {
  if (track.unavailable) return { error: 'Unavailable. Rescan the music folder or import again.' };
  const file = track.externalUri ? new File(track.externalUri) : localFile(track.filename);
  if (!file.exists) return { error: 'Missing copy. Import the original again.' };
  if (file.size !== track.size) return { error: 'Copy size changed. Check the original.' };
  if (await file.digest('SHA-256') !== track.id) {
    return { error: track.externalUri ? 'File changed. Use Rescan Library first.' : 'Copy changed. Check the original.' };
  }
  const result = await inspect(file);
  if (!result.format) return { error: 'Unreadable audio. Check the original.' };
  if (!['mp3', 'flac', 'm4a'].includes(result.format)) return { skipped: true };
  const created = [];
  let saved;
  try {
    const artwork = await saveArtwork(result, created);
    saved = await db.rescan(track.id, result, artwork);
  } catch (error) {
    for (const file of created) discard(file);
    throw error;
  }
  return { track: resolve(saved), warnings: result.warnings };
});

// External sources are read-only. Seekable local SAF audio can be played in
// place. Other providers are staged and hashed like a manual import.
export const ingestSource = (entry, db, known) => serialized(async () => {
  if (entry.reference) {
    const file = new File(entry.uri);
    let id, result;
    try {
      id = await file.digest('SHA-256');
      if (!known.has(id)) result = await inspect(file);
    } catch { /* A non-seekable provider needs the private-copy path below. */ }
    if (entry.previousId && id && entry.previousId !== id) {
      await db.unlinkChanged(entry.uri, entry.previousId);
    }
    const existing = known.get(id);
    if (existing && (existing.externalUri || available(existing))) {
      await db.link(id, { ...entry, reference: !!existing.externalUri });
      return { duplicate: true };
    }
    if (!existing && result?.format) {
      const created = [];
      const track = { ...defaults(entry.name), originalName: entry.name, size: entry.size,
        importedAt: Date.now(), id, filename: id + '.' + result.format };
      track.artwork = await saveArtwork(result, created);
      let saved;
      try { saved = await db.add(track, result, entry); }
      catch (error) {
        for (const image of created) discard(image);
        throw error;
      }
      const resolved = resolve(saved);
      known.set(id, resolved);
      return { track: resolved, warnings: result.warnings };
    }
  }
  return copyOne(entry, db, known, { ...entry, reference: false });
});

async function copyOne(asset, db, known, link) {
  if (!/^(file|content):\/\//.test(asset.uri)) return { error: 'Select a downloaded file.' };
  const source = asset.stage ? null : new File(asset.uri);
  if (asset.size === 0) return { error: 'Empty or unavailable file.' };
  if (Paths.availableDiskSpace < (asset.size ?? 0)) return { error: 'Insufficient storage.' };
  const stage = new File(folder, 'pending.copy');
  if (stage.exists) stage.delete();
  const created = [];
  let committed = false;
  try {
    if (asset.stage) await asset.stage();
    else await source.copy(stage);
    if (!stage.size) return { error: 'Empty or unavailable file.' };
    if (asset.size > 0 && stage.size !== asset.size) return { error: 'Incomplete copy. Try downloading the file again.' };
    const id = await stage.digest('SHA-256');
    const existing = known.get(id);
    if (existing) {
      const target = localFile(existing.filename);
      const restored = !target.exists;
      if (restored) await stage.move(target);
      else if (await target.digest('SHA-256') !== id) {
        return { error: 'Existing copy is damaged. Check your library storage.' };
      }
      if (link) await db.link(id, link);
      else if (!existing.manual || existing.unavailable) {
        await db.makeManual(id);
        known.set(id, resolve({ ...existing, manual: 1, unavailable: 0, externalUri: null }));
        if (!existing.manual && !existing.unavailable) return { pinned: true };
      }
      return restored ? { restored: true } : { duplicate: true };
    }
    const result = await inspect(stage);
    const { format } = result;
    if (!format) return { error: 'Invalid or unsupported audio.' };
    const filename = id + '.' + format;
    const track = {
      id, filename, size: stage.size, importedAt: Date.now(), originalName: asset.name,
      ...defaults(asset.name),
    };
    const audio = localFile(filename);
    if (audio.exists) {
      // Recover a surviving copy without ever overwriting or deleting it on rollback.
      if (await audio.digest('SHA-256') !== id) return { error: 'Existing copy is damaged. Check your library storage.' };
    } else {
      await stage.move(audio);
      created.push(audio);
    }
    track.artwork = await saveArtwork(result, created);
    const saved = await db.add(track, result, link);
    committed = true;
    const resolved = resolve(saved);
    known.set(id, resolved);
    return { track: resolved, warnings: result.warnings };
  } finally {
    // A moved File changes its URI. Always construct a fresh staging reference.
    const pending = new File(folder, 'pending.copy');
    for (const file of committed ? [pending] : [pending, ...created]) {
      try { if (file.exists) file.delete(); } catch { /* Retry orphan cleanup at startup. */ }
    }
  }
}

export function pickMusic() {
  // Android grants direct read access to each selected content URI. Expo Go's
  // shared picker cache is outside the project's scoped File System directory.
  return getDocumentAsync({ multiple: true, type: 'audio/*', copyToCacheDirectory: Platform.OS === 'ios' });
}
