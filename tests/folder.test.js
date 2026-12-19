import { afterEach, beforeEach } from '@jest/globals';
import { DatabaseSync } from 'node:sqlite';
import { repository } from '../src/db/library';
import { buildCatalog } from '../src/library/catalog';
import { scanFolder } from '../src/library/scanFolder';
import { menuRows } from '../src/navigation/menu';
import { adapter } from './sqlite';

const entry = (uri, id, modified = 1) => ({
  uri, id, name: uri.split('/').pop(), size: 48, modified, reference: true,
});
const dir = uri => ({ directory: true, uri });
const song = id => ({
  id, title: id, originalName: id + '.mp3', filename: id + '.mp3', album: 'Test', artist: 'QA',
  size: 48, trackNumber: null, importedAt: 1, genre: 'Test',
});

let sql;
let db;
beforeEach(async () => {
  sql = new DatabaseSync(':memory:');
  db = await repository(adapter(sql));
});
afterEach(() => sql.close());

async function scan(tree, options = {}) {
  const known = buildCatalog(await db.tracks()).byId;
  return scanFolder({
    db, root: 'music', known, authoritative: true, cancelled: () => false, progress() {}, publish() {},
    async list(path) {
      if (!tree[path]) throw new Error('access denied');
      return tree[path];
    },
    async ingest(file) {
      if (!file.id) throw new Error('provider error');
      if (known.has(file.id)) {
        await db.link(file.id, file);
        return { duplicate: true };
      }
      await db.add(song(file.id), null, file);
      known.set(file.id, song(file.id));
      return {};
    },
    ...options,
  });
}

const nested = {
  music: [dir('sub'), entry('music/a.MP3', 'a'), entry('music/info.txt', 'nonMusic')],
  sub: [dir('music'), entry('sub/b.flac', 'b'), entry('sub/duplicate.mp3', 'a')],
};

test('recursive discovery, cycles, duplicate paths, incremental skip and changed fingerprint', async () => {
  expect(await scan(nested)).toMatchObject({ added: 2, duplicates: 1, checked: 3 });
  expect(await scan(nested)).toMatchObject({ added: 0, unchanged: 3 });
  const changed = { ...nested, music: [dir('sub'), entry('music/a.MP3', 'new', 2)] };
  expect(await scan(changed)).toMatchObject({ added: 1, unchanged: 2 });
  expect((await db.tracks()).map(t => t.id)).toEqual(['a', 'b', 'new']);
});

test('move or loss preserves stable IDs, playlists, Favorites, overrides, listening and playback', async () => {
  await scan(nested);
  await db.createList('Mix', 'a');
  await db.members(1, ['a', 'b']);
  await db.listen('a', 8);
  await db.edit('a', { ...song('a'), title: 'Edited' });
  const checkpoint = { current: 'a', position: 6, order: ['a', 'b'] };
  await db.save('playback', checkpoint);
  await scan({ music: [entry('renamed.mp3', 'a')] });
  const catalog = buildCatalog(await db.tracks());
  expect(catalog.byId.get('a')).toMatchObject({ externalUri: 'renamed.mp3', title: 'Edited', listened: 8 });
  expect(catalog.byId.get('b').unavailable).toBe(1);
  expect(catalog.songs.map(t => t.id)).toEqual(['a']);
  await scan({ music: [] });
  expect(buildCatalog(await db.tracks()).songs).toHaveLength(0);
  await scan(nested);
  expect(buildCatalog(await db.tracks()).songs).toHaveLength(2);
  expect((await db.lists()).map(p => p.ids)).toEqual([['a', 'b'], ['a']]);
  expect(await db.read('playback')).toEqual(checkpoint);
});

test.each([
  ['revoked', {}, {}],
  ['failed child', { music: [dir('denied')] }, {}],
  ['unreadable song', { music: [entry('x.mp3', null)] }, {}],
  ['untrusted enumeration', { music: [] }, { authoritative: false }],
  ['limit', nested, { limit: 1 }],
  ['cancel', { music: [] }, { cancelled: () => true }],
])('%s never proves absence', async (label, tree, options) => {
  await scan(nested);
  expect((await scan(tree, options)).status).toBe(label === 'cancel' ? 'cancelled' : 'partial');
  expect(buildCatalog(await db.tracks()).songs).toHaveLength(2);
});

test('switching primary folders leaves manual imports and manually pinned duplicates available', async () => {
  await db.add(song('manual'));
  await scan(nested);
  await db.makeManual('b');
  await scan({ other: [entry('song.mp3', 'x')] }, { root: 'other' });
  expect(buildCatalog(await db.tracks()).songs.map(t => t.id)).toEqual(['b', 'manual', 'x']);
  expect(await db.sources()).toHaveLength(1);
});

test('a replaced external file cannot play under its previous identity during a partial scan', async () => {
  await scan({ music: [entry('a.mp3', 'old'), entry('b.mp3', 'other')] });
  await db.members(1, ['old']);
  const result = await scan({ music: [entry('a.mp3', 'replacement', 2), dir('denied')] });
  expect(result.status).toBe('partial');
  const catalog = buildCatalog(await db.tracks());
  expect(catalog.songs.map(track => track.id)).toEqual(['other', 'replacement']);
  expect(catalog.byId.get('old').unavailable).toBe(1);
  expect((await db.lists())[0].ids).toEqual(['old']);
  expect(menuRows({ page: 'Unavailable' }, {}, catalog, {})[0].action).toBe('options');
});

test('flat alphabetical songs feed search and Add Songs, normalized albums use disc then track and shared covers', () => {
  const catalog = buildCatalog([
    { ...song('z'), title: 'zulu', albumArtist: '  Same  Name ', discNumber: 1, trackNumber: 2 },
    { ...song('b'), title: 'Alpha', artist: 'Guest', albumArtist: 'same name', album: ' TEST ',
      discNumber: 2, trackNumber: 1, cover: { uri: 'file:///art' } },
    { ...song('a'), title: 'Alpha', albumArtist: 'Same Name', trackNumber: 1 },
    { ...song('gone'), unavailable: 1 },
  ]);
  expect(catalog.albums).toHaveLength(1);
  expect(catalog.albums[0].tracks.map(t => t.id)).toEqual(['a', 'z', 'b']);
  expect(catalog.albums[0].cover.uri).toBe('file:///art');
  for (const page of ['Songs', 'Add Songs', 'Search']) {
    expect(menuRows({ page }, {}, catalog, {}).map(r => r.id)).toEqual(['a', 'b', 'z']);
  }
  expect(menuRows({ page: 'Artist', id: 'Guest' }, {}, catalog, {})[0].album).toBe(catalog.albums[0]);
});

test('large unchanged library skips hashing, preserves selections and reconciles only after the last batch', async () => {
  const files = Array.from({ length: 10000 }, (_, i) => entry('library/' + i + '.mp3', String(i)));
  const catalog = buildCatalog(files.map(({ id }, i) => ({
    ...song(id), album: 'Record ' + Math.floor(i / 10), trackNumber: i % 10 + 1,
    title: 'Track ' + String(files.length - i).padStart(5, '0'),
  })));
  const snapshots = files.map(({ id, ...file }) => ({ ...file, root: 'music', trackId: id }));
  let reconciled = 0;
  const result = await scanFolder({
    root: 'music', list: async () => files, known: catalog.byId,
    db: { sources: async () => snapshots, finishFolder: async (_, seen) => { reconciled = seen.size; } },
    ingest: () => { throw new Error('unexpected hash'); }, authoritative: true,
    cancelled: () => false, progress() {}, publish() {},
  });
  expect(result).toMatchObject({ status: 'complete', unchanged: 10000, failed: 0 });
  expect(reconciled).toBe(10000);
  expect(catalog.albums).toHaveLength(1000);
  expect(catalog.songs[0].id).toBe('9999');
  expect(menuRows({ page: 'Search', query: 'Track 00001' }, {}, catalog, {})[0].id).toBe('9999');
  expect(menuRows({ page: 'Add Songs', id: 1 }, {}, catalog, {}, [{ id: 1, ids: ['9999'] }])[0].checked).toBe(true);
});

test('one parent discovers loose files, nested albums and multi-disc folders without regrouping by path', async () => {
  const rock = 'music/Rock/Artist A/Album A';
  const pop = 'music/Pop/Artist B';
  const score = 'music/Soundtracks/Album B';
  const tree = {
    music: [dir('music/Soundtracks'), dir('music/Pop'), entry('music/Root Song.mp3', 'Root Song'),
      dir('music/Rock'), dir('empty'), entry('music/readme.txt', 'text')],
    empty: [],
    'music/Rock': [dir('music/Rock/Artist A')],
    'music/Rock/Artist A': [dir(rock)],
    [rock]: [entry(rock + '/Song B.mp3', 'Song B'), entry(rock + '/Song A.flac', 'Song A')],
    'music/Pop': [dir(pop)],
    [pop]: [entry(pop + '/Song C.m4a', 'Song C')],
    'music/Soundtracks': [dir(score)],
    [score]: [dir(score + '/Disc 1'), dir(score + '/Disc 2')],
    [score + '/Disc 1']: [entry(score + '/Disc 1/Song D.flac', 'Song D')],
    [score + '/Disc 2']: [entry(score + '/Disc 2/Song E.flac', 'Song E')],
  };
  const original = JSON.stringify(tree);
  expect(await scan(tree)).toMatchObject({ checked: 6, added: 6, failed: 0 });
  const sources = await db.sources();
  expect(await scan(tree)).toMatchObject({ checked: 6, unchanged: 6, added: 0 });
  expect(await db.sources()).toEqual(sources);
  expect(JSON.stringify(tree)).toBe(original);
  const catalog = buildCatalog(await db.tracks());
  expect(catalog.songs.map(t => t.title)).toEqual(['Root Song', 'Song A', 'Song B', 'Song C', 'Song D', 'Song E']);
  // The synthetic ingest supplies identical album tags across different folders.
  expect(catalog.albums).toHaveLength(1);
  expect(catalog.albums[0].tracks).toHaveLength(6);
  tree['music/Pop'].push(entry('music/Pop/Song F.mp3', 'Song F'));
  expect(await scan(tree)).toMatchObject({ unchanged: 6, added: 1 });
  expect(await db.sources()).toEqual(expect.arrayContaining(sources));
  expect(await scan({ ...tree, [score]: null })).toMatchObject({ failed: 1 });
  expect(buildCatalog(await db.tracks()).songs).toHaveLength(7);
});
