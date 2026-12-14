import { jest } from '@jest/globals';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { Paths } from 'expo-file-system';
import { flac, apic, mp3, bytes } from './metadataFixtures';
import { cleanFiles, importOne, ingestSource, reconcile, rescanOne } from '../src/library/files';
import { repository } from '../src/db/library';
import { adapter } from './sqlite';
import { scanFolder } from '../src/library/scanFolder';

// Exercise actual copies, SHA-256, rollback, and close/reopen via Node on disk.
// Native URI grants and decoder behavior require separate device checks.
jest.mock('expo-document-picker', () => ({}));
jest.mock('expo-file-system', () => {
  const fs = require('node:fs');
  const crypto = require('node:crypto');
  fs.mkdirSync('.expo', { recursive: true });
  const root = fs.mkdtempSync('.expo/rewind-test-');
  class Directory {
    constructor(base, name) { this.path = base + '/' + name; }
    create() { fs.mkdirSync(this.path, { recursive: true }); }
    list() { return fs.readdirSync(this.path).map(name => new File(this, name)); }
  }
  class File {
    constructor(base, name) {
      this.path = name ? base.path + '/' + name : base.replace(/^file:\/\//, '');
      this.name = name;
    }
    get uri() { return 'file://' + this.path; }
    get size() { return fs.statSync(this.path).size; }
    get exists() { return fs.existsSync(this.path); }
    create() { fs.writeFileSync(this.path, new Uint8Array()); }
    write(data) { return fs.promises.writeFile(this.path, data); }
    delete() { fs.unlinkSync(this.path); }
    copy(target) { return fs.promises.copyFile(this.path, target.path); }
    async move(target) { await fs.promises.rename(this.path, target.path); this.path = target.path; }
    digest(name) { return crypto.createHash(name).update(fs.readFileSync(this.path)).digest('hex'); }
    open() {
      const data = fs.readFileSync(this.path);
      return { offset: 0, readBytes(n) { return data.subarray(this.offset, this.offset + n); }, close() {} };
    }
  }
  return { Directory, File, Paths: { document: root, availableDiskSpace: 100000 }, FileMode: { ReadOnly: 1 } };
});

test('changed bytes cannot overwrite tags or pass for a healthy duplicate on disk', async () => {
  const root = Paths.document;
  fs.mkdirSync(root, { recursive: true });
  const sql = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sql));
    await reconcile(db);
    const known = new Map();
    const asset = { uri: 'file://' + root + '/owned.flac', name: 'owned.flac' };
    const original = flac(['TITLE=One']);
    fs.writeFileSync(root + '/owned.flac', original);
    const { track } = await importOne(asset, db, known);
    const copy = root + '/rewind-v1/' + track.filename;
    fs.writeFileSync(copy, flac(['TITLE=Two']));
    expect((await rescanOne(track, db)).error).toMatch(/changed/i);
    expect((await db.tracks())[0].title).toBe('One');
    expect((await importOne(asset, db, known)).error).toMatch(/damaged/i);
    expect(fs.readFileSync(root + '/owned.flac')).toEqual(original);
  } finally {
    sql.close();
    fs.rmSync(root, { recursive: true });
  }
});

test('a verified invalid replacement stops resolving to the old song even on a partial scan', async () => {
  const root = Paths.document;
  fs.mkdirSync(root, { recursive: true });
  const sql = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sql));
    await reconcile(db);
    const original = flac(['TITLE=One']);
    const file = root + '/outside.flac';
    const scan = async modified => scanFolder({
      root, db, known: new Map((await db.tracks()).map(t => [t.id, t])), ingest: ingestSource,
      list: async () => [{ name: 'outside.flac', uri: 'file://' + file, size: original.length, reference: true, modified }],
      cancelled: () => false, progress() {}, publish() {}, authoritative: true,
    });
    fs.writeFileSync(file, original);
    await scan(1);
    const [song] = await db.tracks();
    await db.members(1, [song.id]);
    fs.writeFileSync(file, new Uint8Array(original.length));
    expect((await scan(2)).status).toBe('partial');
    expect((await db.tracks())[0]).toMatchObject({ id: song.id, unavailable: 1 });
    fs.writeFileSync(file, original);
    await scan(3);
    expect((await db.tracks())[0]).toMatchObject({ id: song.id, unavailable: 0 });
    expect((await db.lists())[0].ids).toEqual([song.id]);
  } finally {
    sql.close();
    fs.rmSync(root, { recursive: true });
  }
});

test('durable import, failure cleanup, reimport, restart and post-crash deletion', async () => {
  const root = Paths.document;
  fs.mkdirSync(root, { recursive: true });
  const source = root + '/source.wav';
  const data = fs.readFileSync('assets/wheel-click.wav');
  fs.writeFileSync(source, data);
  const asset = { name: 'Take.wav', uri: 'file://' + source, size: data.length };
  const folder = root + '/rewind-v1';
  const file = root + '/library.db';
  let sqlite = new DatabaseSync(file);
  try {
    const db = await repository(adapter(sqlite));
    const known = new Map();
    await reconcile(db);
    expect(await importOne({ ...asset, size: 200000 }, db, known)).toMatchObject({ error: 'Insufficient storage.' });
    expect((await importOne({ ...asset, size: 2000 }, db, known)).error).toMatch(/Incomplete/);
    const reject = { add: async () => { throw new Error('full'); } };
    await expect(importOne(asset, reject, known)).rejects.toThrow('full');
    expect(fs.readdirSync(folder)).toEqual([]);
    const [{ track }, duplicate] = await Promise.all([
      importOne(asset, db, known), importOne({ ...asset, name: 'Renamed.wav' }, db, known),
    ]);
    expect(duplicate).toEqual({ duplicate: true });
    expect(track.filename).toMatch(/^[a-f0-9]{64}\.wav$/);
    await db.createList('Demo', track.id);
    await db.save('playback', { current: track.id, position: 0.01 });
    sqlite.close();
    sqlite = new DatabaseSync(file);
    const reopened = await repository(adapter(sqlite));
    expect((await reconcile(reopened)).tracks[0].title).toBe('Take');
    expect((await reopened.lists())[1].ids).toEqual([track.id]);
    expect((await reopened.read('playback')).current).toBe(track.id);
    await reopened.remove([track.id]);
    expect(fs.readdirSync(folder)).toEqual([track.filename]);
    await reconcile(reopened);
    expect(fs.readdirSync(folder)).toEqual([]);
    expect(fs.readFileSync(source).equals(data)).toBe(true);
  } finally {
    sqlite.close();
    fs.rmSync(root, { recursive: true });
  }
});

test('rescan repairs stored copies, persists edits and lyrics and retains a shared cover until last delete', async () => {
  const root = Paths.document;
  fs.mkdirSync(root, { recursive: true });
  const path = root + '/metadata.db';
  let sqlite = new DatabaseSync(path);
  try {
    const db = await repository(adapter(sqlite));
    await reconcile(db);
    const known = new Map();
    async function add(data, name) {
      const file = root + '/' + name;
      fs.writeFileSync(file, data);
      const result = await importOne({ name, size: data.length, uri: 'file://' + file }, db, known);
      expect(result.warnings).toEqual([]);
      return result.track;
    }
    const first = await add(flac(['TITLE=Title', 'ARTIST=Artist', 'ALBUM=Record', 'LYRICS=[00:01]Test']), 'a.flac');
    const second = await add(mp3(3, [['TIT2', bytes(0, 'Two')], ['APIC', apic]]), 'b.mp3');
    expect(first.artwork).toMatch(/^[a-f0-9]{64}\.png$/);
    expect(second.cover.uri).toBe(first.cover.uri);
    expect(first.title).toBe('Title');
    await db.edit(first.id, { ...first, title: 'My title', genre: 'Private' });
    await db.listen(first.id, 3.25);
    await db.createList('Mix', first.id);
    await db.members(1, [first.id]);
    const playback = { current: first.id, order: [second.id, first.id], position: 24, volume: 0.8 };
    await db.save('playback', playback);
    // Existing visible columns can be stale. Rescan reads only the private copy.
    fs.unlinkSync(root + '/a.flac');
    sqlite.prepare("UPDATE tracks SET artist='Unknown Artist', album='Unknown Album' WHERE id=?").run(first.id);
    const coverPath = root + '/rewind-v1/' + first.artwork;
    const original = fs.readFileSync(coverPath);
    fs.writeFileSync(coverPath, 'broken');
    await rescanOne(first, db);
    expect(fs.readFileSync(coverPath)).toEqual(original);
    fs.unlinkSync(coverPath);
    const repaired = await rescanOne(first, db);
    expect(fs.readFileSync(coverPath)).toEqual(original);
    expect(repaired.track).toMatchObject({ id: first.id, title: 'My title', artist: 'Artist',
      genre: 'Private', album: 'Record', listened: 3.25, duration: 123 });
    sqlite.close();
    sqlite = new DatabaseSync(path);
    const reopened = await repository(adapter(sqlite));
    const { tracks } = await reconcile(reopened);
    expect(tracks.find(t => t.id === first.id)).toMatchObject({ title: 'My title', album: 'Record', duration: 123 });
    expect(await reopened.embedded(first.id)).toMatchObject({ raw: { TITLE: ['Title'] },
      lyrics: [{ kind: 'lrc', text: '[00:01]Test' }] });
    expect(await reopened.read('playback')).toEqual(playback);
    expect((await reopened.lists()).map(l => l.ids)).toEqual([[first.id], [first.id]]);
    await reopened.remove([first.id]);
    await cleanFiles(first, reopened);
    expect((await reconcile(reopened)).tracks[0].cover.uri).toBe(first.cover.uri);
    expect(await reopened.embedded(first.id)).toBeFalsy();
    await reopened.remove([second.id]);
    await cleanFiles(second, reopened);
    expect(fs.readdirSync(root + '/rewind-v1')).toEqual([]);
  } finally {
    sqlite.close();
    fs.rmSync(root, { recursive: true });
  }
});

test('folder ingestion reuses metadata, shares identical audio and preserves external originals through removal', async () => {
  const root = Paths.document;
  fs.mkdirSync(root, { recursive: true });
  const sqlite = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sqlite));
    const known = new Map();
    await reconcile(db);
    const data = flac(['TITLE=Local', 'ARTIST=Test', 'ALBUM=All']);
    const source = root + '/outside.flac';
    fs.writeFileSync(source, data);
    const uri = 'file://' + source;
    const entry = { uri, name: 'outside.flac', size: data.length, root, reference: true };
    const first = await ingestSource(entry, db, known);
    expect(first.track).toMatchObject({ title: 'Local', externalUri: uri, manual: 0 });
    const folder = root + '/rewind-v1';
    expect(fs.readdirSync(folder).some(f => f.endsWith('.flac'))).toBe(false);
    await db.members(1, [first.track.id]);
    const reopened = await reconcile(db);
    expect(reopened.tracks[0].uri).toBe(uri);
    expect(reopened.missing).toBe(0);
    expect(await importOne(entry, db, known)).toEqual({ pinned: true });
    expect(await importOne(entry, db, known)).toEqual({ duplicate: true });
    await db.finishFolder('different', new Set());
    const pinned = (await reconcile(db)).tracks;
    expect(pinned).toHaveLength(1);
    expect(pinned[0]).toMatchObject({ id: first.track.id, manual: 1, externalUri: null, unavailable: 0 });
    expect((await db.lists())[0].ids).toEqual([first.track.id]);
    await db.remove([first.track.id]);
    await cleanFiles(pinned[0], db);
    expect(fs.readFileSync(source).equals(data)).toBe(true);
    const copied = await ingestSource({ ...entry, reference: false }, db, new Map());
    expect(copied.track).toMatchObject({ manual: 0, externalUri: null, title: 'Local' });
    await db.finishFolder(root, new Set());
    expect((await reconcile(db)).tracks[0].unavailable).toBe(1);
    expect(fs.readFileSync(source).equals(data)).toBe(true);
  } finally {
    sqlite.close();
    fs.rmSync(root, { recursive: true });
  }
});
