import { adapter } from './sqlite';
import { DatabaseSync } from 'node:sqlite';
import { insertTrack, repository, schema, trackParams } from '../src/db/library';
import { buildCatalog } from '../src/library/catalog';
import { recoveryPlan } from '../src/library/recovery';
import { audioFormat } from '../src/library/tags';
import { id3Length } from '../src/library/id3';

const row = { id: 'hash', filename: 'hash.mp3', originalName: 'one.mp3', title: "I'm here", artist: 'A',
  album: 'Evening', genre: 'Jazz', trackNumber: 2, size: 30, importedAt: 100 };

test('recovery flags missing audio but protects its artwork and other live files', () => {
  const a = 'a'.repeat(64);
  const b = 'b'.repeat(64);
  const live = { id: a, filename: a + '.mp3', artwork: a + '.jpg' };
  const lost = { id: b, filename: b + '.aac', artwork: b + '.png' };
  const files = ['pending.copy', 'other.mp3', a + '.mp3', a + '.jpg', b + '.png', b + '.flac'];
  const plan = recoveryPlan([live, lost], files, new Set([b + '.png', b + '.flac']));
  expect(plan.retained).toEqual([live]);
  expect(plan.missing).toEqual([b]);
  expect([...plan.unused]).toEqual(['pending.copy', b + '.flac']);
  expect(recoveryPlan([live], [a + '.mp3']).retained).toEqual([live]);
});

test('real SQLite migration, duplicate hash rejection, checkpoint and deletion', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const connection = adapter(sqlite);
  try {
    const db = await repository(connection);
    await db.add(row);
    await expect(db.add({ ...row, originalName: 'renamed.mp3' })).rejects.toThrow(/UNIQUE/);
    await Promise.all([db.save('playback', { position: 1 }), db.save('playback', { position: 8 })]);
    const reopened = await repository(connection);
    expect(await reopened.tracks()).toEqual([{ ...row, artwork: null, listened: 0, manual: 1, unavailable: 0, externalUri: null }]);
    expect(await reopened.read('playback')).toEqual({ position: 8 });
    await reopened.remove([row.id]);
    expect(await db.tracks()).toEqual([]);
  } finally { sqlite.close(); }
});

test('album groups retain artist identity, first available artwork and track order', () => {
  const catalog = buildCatalog([row, { ...row, id: 'two', trackNumber: 1, cover: { uri: 'local' } },
    { ...row, id: 'three', artist: 'B' }]);
  expect(catalog.albums).toHaveLength(2);
  const first = catalog.albums.find(a => a.artist === 'A');
  expect(first.tracks.map(t => t.id)).toEqual(['two', 'hash']);
  expect(first.cover.uri).toBe('local');
});

test('rejects a renamed text file and requires MPEG audio framing', () => {
  const data = new Uint8Array(834);
  expect(audioFormat(data, data.length)).toBeNull();
  data.set([255, 251, 144, 0]);
  expect(audioFormat(data, data.length)).toBeNull();
  data.set([255, 251, 144, 0], 417);
  expect(audioFormat(data, data.length)).toBe('mp3');
});

test('an isolated sync word inside arbitrary data is not an AAC track', () => {
  const bytes = new Uint8Array(64);
  bytes.set([255, 241, 80, 128, 2, 31, 252], 1);
  expect(audioFormat(bytes, bytes.length)).toBeNull();
  bytes.set([255, 241, 80, 128, 2, 31, 252], 17);
  expect(audioFormat(bytes, bytes.length)).toBe('aac');
});

test('a malformed or oversized ID3 header cannot cause an unbounded tag read', () => {
  const header = Uint8Array.of(73, 68, 51, 4, 0, 0, 127, 127, 127, 127);
  expect(id3Length(header)).toBe(268435465);
  header[9] = 255;
  expect(id3Length(header)).toBe(0);
});

test('a database with a newer schema is left intact', async () => {
  const connection = { execAsync: async () => {}, getFirstAsync: async () => ({ user_version: 9 }) };
  await expect(repository(connection)).rejects.toThrow(/newer version/);
});

test('v1 migration retains songs and settings, ordered collections survive reopen and cascade safely', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(schema);
    sqlite.prepare(insertTrack).run(...trackParams(row));
    sqlite.prepare('INSERT INTO state VALUES (?, ?)').run('settings', JSON.stringify({ theme: 'Retro' }));
    const db = await repository(adapter(sqlite));
    await db.add({ ...row, id: 'b', filename: 'b.mp3' });
    await db.createList('My mix', row.id);
    await db.members(1, ['b', row.id]);
    await db.members(2, [row.id, 'b']);
    await db.renameList(2, "John's mix");
    await db.edit(row.id, { ...row, artist: 'New Artist' });
    await db.listen(row.id, 2.75);
    await db.listen(row.id, 0.75);
    await expect(db.members(2, ['b', 'missing'])).rejects.toThrow(/FOREIGN KEY/);
    const restored = await repository(adapter(sqlite));
    expect(await restored.read('settings')).toEqual({ theme: 'Retro' });
    expect((await restored.tracks()).find(t => t.id === row.id)).toMatchObject({ artist: 'New Artist', listened: 3.5 });
    expect(await restored.lists()).toEqual([
      { id: 1, name: 'Favorites', ids: ['b', 'hash'] },
      { id: 2, name: "John's mix", ids: ['hash', 'b'] },
    ]);
    await restored.remove([row.id]);
    expect(await restored.retired()).toEqual([{ name: row.filename }]);
    expect((await restored.lists()).map(list => list.ids)).toEqual([['b'], ['b']]);
    await restored.deleteList(2);
    await restored.deleteList(1);
    await restored.renameList(1, 'Other');
    expect(await db.lists()).toEqual([{ id: 1, name: 'Favorites', ids: ['b'] }]);
    expect(await db.tracks()).toHaveLength(1);
    await restored.reset();
    expect(await db.tracks()).toEqual([]);
    expect(await db.lists()).toEqual([{ id: 1, name: 'Favorites', ids: [] }]);
    expect(await db.read('settings')).toBeNull();
  } finally { sqlite.close(); }
});

test('a new or partially restored database cannot authorize erasing orphaned media', () => {
  const song = 'a'.repeat(64) + '.mp3';
  const picture = 'a'.repeat(64) + '.jpg';
  const plan = recoveryPlan([], [song, picture, 'pending.copy', 'other.mp3']);
  expect([...plan.unused]).toEqual(['pending.copy']);
  expect(plan.unclaimed).toEqual([song]);
});

test('reimport cancels pending deletion and reset records outstanding cleanup atomically', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sqlite));
    const track = { ...row, artwork: 'art.jpg' };
    await db.add(track);
    await db.remove([row.id]);
    expect(await db.retired()).toHaveLength(2);
    await db.add(track);
    expect(await db.retired()).toEqual([]);
    await db.reset();
    expect(await db.retired()).toHaveLength(2);
    await db.clearRetired();
    expect(await db.retired()).toEqual([]);
  } finally { sqlite.close(); }
});

test('large membership edits keep order and roll back a bad id in a later batch', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sqlite));
    const ids = Array.from({ length: 510 }, (_, i) => String(i));
    for (const id of ids) await db.add({ ...row, id, filename: id + '.mp3' });
    await db.members(1, ids);
    await expect(db.members(1, [...ids.slice(1), 'missing'])).rejects.toThrow(/FOREIGN KEY/);
    expect((await db.lists())[0].ids).toEqual(ids);
  } finally { sqlite.close(); }
});

test('old library repairs fallback fields without overwriting an unmarked legacy edit, even on retry', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(schema);
    const old = { ...row, title: 'one', artist: 'Unknown Artist', album: 'Hand entered',
      genre: 'Unknown Genre', trackNumber: null };
    sqlite.prepare(insertTrack).run(...trackParams(old));
    const db = await repository(adapter(sqlite));
    const result = { fields: { title: 'Embedded', artist: 'A', album: 'B', genre: 'Folk',
      trackNumber: 4, raw: {} }, lyrics: [] };
    await expect(db.rescan(old.id, { ...result, lyrics: [1n] })).rejects.toThrow();
    expect((await db.tracks())[0]).toMatchObject(old);
    const saved = await db.rescan(old.id, result);
    expect(saved).toMatchObject({ title: 'Embedded', artist: 'A', album: 'Hand entered', trackNumber: 4 });
    await db.edit(old.id, { ...saved, artist: 'Unknown Artist', trackNumber: null });
    const again = await db.rescan(old.id, result);
    expect(again).toMatchObject({ artist: 'Unknown Artist', album: 'Hand entered', trackNumber: null });
  } finally { sqlite.close(); }
});
