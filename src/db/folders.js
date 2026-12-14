// Existing imports remain independent. An external URI is never a cleanup path.
export const folderSchema = `
  ALTER TABLE tracks ADD COLUMN manual INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE tracks ADD COLUMN externalUri TEXT;
  ALTER TABLE tracks ADD COLUMN unavailable INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE folder_sources (
    uri TEXT PRIMARY KEY NOT NULL, root TEXT NOT NULL,
    trackId TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    size INTEGER, modified INTEGER
  );
  CREATE INDEX source_track ON folder_sources(trackId);
  PRAGMA user_version = 5;
`;

export async function linkSource(db, id, source) {
  await db.runAsync('INSERT OR REPLACE INTO folder_sources(uri,root,trackId,size,modified) VALUES (?,?,?,?,?)',
    source.uri, source.root, id, source.size ?? null, source.modified ?? null);
  await db.runAsync('UPDATE tracks SET externalUri=?, unavailable=0 WHERE id=? AND manual=0',
    source.reference ? source.uri : null, id);
}

export function folderRepository(db, run, atomic) {
  const sources = () => db.getAllAsync('SELECT * FROM folder_sources');
  return {
    sources: () => run(sources),
    // A different verified digest disproves just this locator. Keep the
    // underlying track and all references even if the new file is invalid.
    unlinkChanged: (uri, id) => run(() => db.runAsync(
      'DELETE FROM folder_sources WHERE uri=? AND trackId=?', uri, id)),
    link: (id, source) => atomic(() => linkSource(db, id, source)),
    makeManual: id => run(() => db.runAsync('UPDATE tracks SET manual=1, externalUri=NULL, unavailable=0 WHERE id=?', id)),
    // Only a complete enumeration may retire old paths or mark a song missing.
    finishFolder: async (root, seen) => {
      let changed = false;
      await atomic(async () => {
        const stale = (await sources()).filter(row => row.root !== root || !seen.has(row.uri));
        for (let offset = 0; offset < stale.length; offset += 250) {
          const batch = stale.slice(offset, offset + 250);
          await db.runAsync('DELETE FROM folder_sources WHERE uri IN (' + batch.map(() => '?').join(',') + ')',
            ...batch.map(row => row.uri));
        }
        const missing = await db.runAsync(`UPDATE tracks SET unavailable=1 WHERE manual=0 AND unavailable=0
          AND NOT EXISTS (SELECT 1 FROM folder_sources s WHERE s.trackId=tracks.id)`);
        // The primary copy can disappear while another byte-identical path remains.
        const moved = await db.runAsync(`UPDATE tracks SET externalUri=(SELECT min(uri) FROM folder_sources s WHERE s.trackId=tracks.id)
          WHERE manual=0 AND unavailable=0 AND externalUri IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM folder_sources s WHERE s.trackId=tracks.id AND s.uri=tracks.externalUri)`);
        changed = !!(missing.changes || moved.changes);
      });
      return changed;
    },
  };
}
