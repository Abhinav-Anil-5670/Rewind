import { historyRepository, historySchema } from './history';
import { folderSchema, folderRepository, linkSource } from './folders';
import { defaults } from '../library/metadata';

export const schema = `
  CREATE TABLE IF NOT EXISTS tracks (
    id TEXT PRIMARY KEY NOT NULL,
    filename TEXT UNIQUE NOT NULL,
    originalName TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    album TEXT NOT NULL,
    genre TEXT NOT NULL,
    trackNumber INTEGER,
    artwork TEXT,
    size INTEGER NOT NULL,
    importedAt INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS state (name TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  PRAGMA user_version = 1;
`;

export const insertTrack = `INSERT INTO tracks
  (id, filename, originalName, title, artist, album, genre, trackNumber, artwork, size, importedAt)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

export function trackParams(t) {
  return [t.id, t.filename, t.originalName, t.title, t.artist, t.album, t.genre,
    t.trackNumber ?? null, t.artwork ?? null, t.size, t.importedAt];
}

const writeState = 'INSERT OR REPLACE INTO state (name, value) VALUES (?, ?)';

const collections = `
  CREATE TABLE playlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK(length(trim(name)) BETWEEN 1 AND 80)
  );
  INSERT INTO playlists(id, name) VALUES (1, 'Favorites');
  CREATE TABLE playlist_tracks (
    playlistId INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    trackId TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    PRIMARY KEY(playlistId, trackId),
    UNIQUE(playlistId, position)
  );
  CREATE INDEX membership ON playlist_tracks(trackId);
  ALTER TABLE tracks ADD COLUMN listened REAL NOT NULL DEFAULT 0;
  PRAGMA user_version = 2;
`;

// A file can outlive a committed deletion. Only a database tombstone allows
// cleanup of audio. A lost or newly created database is not proof of deletion.
const cleanup = `
  CREATE TABLE retired_files (name TEXT PRIMARY KEY NOT NULL);
  CREATE TRIGGER retire_media AFTER DELETE ON tracks BEGIN
    INSERT OR IGNORE INTO retired_files VALUES (OLD.filename);
    INSERT OR IGNORE INTO retired_files SELECT OLD.artwork WHERE OLD.artwork IS NOT NULL;
  END;
  CREATE TRIGGER retain_media AFTER INSERT ON tracks BEGIN
    DELETE FROM retired_files WHERE name=NEW.filename OR name=NEW.artwork;
  END;
  PRAGMA user_version = 3;
`;

// NULL overrides identifies pre-v4 rows. Their old values have no edit history.
const metadataSchema = `
  ALTER TABLE tracks ADD COLUMN overrides TEXT;
  ALTER TABLE tracks ADD COLUMN details TEXT;
  CREATE TABLE embedded (
    trackId TEXT PRIMARY KEY NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    raw TEXT NOT NULL, lyrics TEXT NOT NULL
  );
  CREATE INDEX artwork_users ON tracks(artwork);
  CREATE TRIGGER change_picture AFTER UPDATE OF artwork ON tracks
  WHEN OLD.artwork IS NOT NEW.artwork BEGIN
    INSERT OR IGNORE INTO retired_files SELECT OLD.artwork WHERE OLD.artwork IS NOT NULL;
    DELETE FROM retired_files WHERE name=NEW.artwork;
  END;
  PRAGMA user_version = 4;
`;

function parse(value, fallback) {
  try { return JSON.parse(value) ?? fallback; } catch { return fallback; }
}

const editable = ['title', 'artist', 'album', 'genre', 'trackNumber'];

function editedKeys(track) {
  if (track.overrides != null) return new Set(parse(track.overrides, []));
  const fallback = defaults(track.originalName);
  return new Set(editable.filter(key => track[key] !== fallback[key]));
}

function hydrate({ details, overrides, ...track }) {
  const fields = parse(details, {});
  if (Array.isArray(fields.artists) && fields.artists.join('; ') !== track.artist &&
      track.artist !== 'Unknown Artist') {
    fields.artists = track.artist.split(';').map(s => s.trim()).filter(Boolean);
  }
  return { ...fields, ...track };
}

export async function repository(db) {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  const { user_version: version } = await db.getFirstAsync('PRAGMA user_version');
  if (version > 8) throw new Error('This library needs a newer version of Rewind.');
  if (version < 8) await db.withTransactionAsync(async () => {
    if (!version) await db.execAsync(schema);
    if (version < 2) await db.execAsync(collections);
    if (version < 3) await db.execAsync(cleanup);
    if (version < 4) await db.execAsync(metadataSchema);
    if (version < 5) await db.execAsync(folderSchema);
    if (version < 6) await db.execAsync(`CREATE TABLE lyric_settings (
      trackId TEXT PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
      signature TEXT, lrc TEXT, advance INTEGER NOT NULL DEFAULT 0
    );
    PRAGMA user_version = 6;`);
    // Only LRCLIB wrote signature/lrc in v6. Keep the original offset for
    // embedded lyrics and carry a previous online offset forward if present.
    if (version < 7) await db.execAsync(`ALTER TABLE lyric_settings ADD COLUMN onlineAdvance INTEGER NOT NULL DEFAULT 0;
      UPDATE lyric_settings SET onlineAdvance=advance WHERE signature IS NOT NULL;
      PRAGMA user_version = 7;`);
    await db.execAsync(historySchema);
  });

  // Serialize reads too. The transaction and its FK pragma must use the same
  // connection, with no unrelated checkpoint writes entering the transaction.
  let tail = Promise.resolve();
  function run(task) {
    const result = tail.then(task);
    tail = result.catch(() => {});
    return result;
  }
  const atomic = task => run(() => db.withTransactionAsync(task));
  const execute = (sql, ...values) => run(() => db.runAsync(sql, ...values));
  const insert = (list, id, position) => db.runAsync(
    'INSERT INTO playlist_tracks(playlistId, trackId, position) VALUES (?, ?, ?)', list, id, position);
  const find = id => db.getFirstAsync('SELECT * FROM tracks WHERE id=?', id);

  async function writeMetadata(id, result, artwork, fresh) {
    const row = await find(id);
    if (!row) throw new Error('Track is no longer in the library.');
    const overrides = fresh ? new Set() : editedKeys(row);
    const fallback = defaults(row.originalName);
    const { raw: extracted, ...fields } = result.fields;
    let raw = extracted;
    const values = editable.map(key => {
      const value = overrides.has(key) ? row[key] : fields[key] ?? row[key] ?? fallback[key];
      delete fields[key];
      return value;
    });
    // A partial read must not erase previously usable lyrics or technical fields.
    let lyrics = result.lyrics;
    if (!fresh && result.warnings?.length) {
      for (const [key, value] of Object.entries(parse(row.details, {}))) {
        if (fields[key] == null || (Array.isArray(fields[key]) && !fields[key].length)) fields[key] = value;
      }
      const previous = await db.getFirstAsync('SELECT raw,lyrics FROM embedded WHERE trackId=?', id);
      if (!lyrics.length) lyrics = parse(previous?.lyrics, []);
      if (previous) raw = { ...parse(previous.raw, {}), ...raw };
    }
    // Keep large lyrics and raw tags out of the startup and browsing query.
    await db.runAsync(`UPDATE tracks SET title=?, artist=?, album=?, genre=?, trackNumber=?,
      artwork=?, overrides=?, details=? WHERE id=?`, ...values, artwork ?? row.artwork,
    JSON.stringify([...overrides]), JSON.stringify(fields), id);
    await db.runAsync('INSERT OR REPLACE INTO embedded(trackId,raw,lyrics) VALUES (?,?,?)',
      id, JSON.stringify(raw), JSON.stringify(lyrics));
    return hydrate(await find(id));
  }

  return {
    ...historyRepository(db, run, execute),
    ...folderRepository(db, run, atomic),
    retired: () => run(() => db.getAllAsync('SELECT name FROM retired_files')),
    clearRetired: () => execute('DELETE FROM retired_files'),
    // A verified replacement at the same path must never play under the old
    // song's identity, even if the rest of this scan is interrupted.
    tracks: () => run(async () => (await db.getAllAsync(`SELECT t.*, s.trackId AS locatorId
      FROM tracks t LEFT JOIN folder_sources s ON t.externalUri=s.uri
      ORDER BY t.importedAt DESC, t.id`)).map(({ locatorId, ...row }) =>
      hydrate(row.externalUri && locatorId !== row.id ? { ...row, unavailable: 1 } : row))),
    lyricSettings: id => run(() => db.getFirstAsync('SELECT * FROM lyric_settings WHERE trackId=?', id)),
    cacheLyrics: (id, key, lrc) => execute(`INSERT INTO lyric_settings(trackId,signature,lrc) VALUES (?,?,?)
      ON CONFLICT(trackId) DO UPDATE SET onlineAdvance=CASE WHEN signature=excluded.signature THEN onlineAdvance ELSE 0 END,
      signature=excluded.signature,lrc=excluded.lrc`, id, key, lrc),
    advanceLyrics: (id, ms, source) => source === 'lrclib'
      ? execute('UPDATE lyric_settings SET onlineAdvance=? WHERE trackId=?', ms, id)
      : execute(`INSERT INTO lyric_settings(trackId,advance) VALUES (?,?)
        ON CONFLICT(trackId) DO UPDATE SET advance=excluded.advance`, id, ms),
    embedded: id => run(async () => {
      const data = await db.getFirstAsync('SELECT raw,lyrics FROM embedded WHERE trackId=?', id);
      return data && { raw: parse(data.raw, {}), lyrics: parse(data.lyrics, []) };
    }),
    artworkUsed: name => run(async () => !!(await db.getFirstAsync('SELECT 1 FROM tracks WHERE artwork=? LIMIT 1', name))),
    read: key => run(async () => {
      const row = await db.getFirstAsync('SELECT value FROM state WHERE name = ?', key);
      try { return JSON.parse(row?.value ?? 'null'); } catch { return null; }
    }),
    save: (key, value) => execute(writeState, key, JSON.stringify(value)),
    async add(track, result, source) {
      let saved;
      await atomic(async () => {
        await db.runAsync(insertTrack, ...trackParams(track));
        if (source) {
          await db.runAsync('UPDATE tracks SET manual=0 WHERE id=?', track.id);
          await linkSource(db, track.id, source);
        }
        if (result) saved = await writeMetadata(track.id, result, track.artwork, true);
      });
      return saved ?? track;
    },
    async rescan(id, result, artwork) {
      let saved;
      await atomic(async () => { saved = await writeMetadata(id, result, artwork, false); });
      return saved;
    },
    remove: ids => atomic(async () => {
      for (const id of ids) await db.runAsync('DELETE FROM tracks WHERE id = ?', id);
    }),
    edit: (id, tags) => atomic(async () => {
      const row = await find(id);
      const overrides = editedKeys(row);
      for (const key of editable) {
        if (row[key] !== tags[key]) overrides.add(key);
      }
      await db.runAsync('UPDATE tracks SET title=?, artist=?, album=?, genre=?, trackNumber=?, overrides=? WHERE id=?',
        tags.title, tags.artist, tags.album, tags.genre, tags.trackNumber, JSON.stringify([...overrides]), id);
    }),
    listen: (id, seconds) => execute('UPDATE tracks SET listened = listened + ? WHERE id=?', seconds, id),
    lists: () => run(async () => {
      const rows = await db.getAllAsync(`SELECT p.id, p.name, m.trackId FROM playlists p
        LEFT JOIN playlist_tracks m ON m.playlistId=p.id ORDER BY p.id, m.position`);
      const lists = new Map();
      for (const { id, name, trackId } of rows) {
        if (!lists.has(id)) lists.set(id, { id, name, ids: [] });
        if (trackId) lists.get(id).ids.push(trackId);
      }
      return [...lists.values()];
    }),
    createList: (name, trackId) => atomic(async () => {
      const result = await db.runAsync('INSERT INTO playlists(name) VALUES (?)', name);
      if (trackId) await insert(result.lastInsertRowId, trackId, 0);
    }),
    renameList: (id, name) => execute('UPDATE playlists SET name=? WHERE id=? AND id<>1', name, id),
    deleteList: id => execute('DELETE FROM playlists WHERE id=? AND id<>1', id),
    members: (list, ids) => atomic(async () => {
      await db.runAsync('DELETE FROM playlist_tracks WHERE playlistId=?', list);
      // Stay below SQLite's conservative 999-parameter limit.
      for (let offset = 0; offset < ids.length; offset += 250) {
        const batch = ids.slice(offset, offset + 250);
        const values = batch.map(() => '(?, ?, ?)').join(',');
        await db.runAsync('INSERT INTO playlist_tracks(playlistId, trackId, position) VALUES ' + values,
          ...batch.flatMap((id, index) => [list, id, offset + index]));
      }
    }),
    reset: () => atomic(() => db.execAsync('DELETE FROM tracks; DELETE FROM playlists WHERE id<>1; DELETE FROM state;')),
    close: () => run(() => db.closeAsync()),
  };
}
