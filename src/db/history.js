// Keep one aggregate per stable track. Recently Played can be cleared without
// losing the timestamp used to break ties in Most Played.
export const historySchema = `
  CREATE TABLE playback_history (
    trackId TEXT PRIMARY KEY NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    recentAt INTEGER,
    plays INTEGER NOT NULL DEFAULT 0 CHECK(plays >= 0),
    lastPlayedAt INTEGER,
    lastSession TEXT NOT NULL
  );
  CREATE INDEX history_recent ON playback_history(recentAt DESC, trackId);
  CREATE INDEX history_plays ON playback_history(plays DESC, lastPlayedAt DESC, trackId);
  PRAGMA user_version = 8;`;

const available = `FROM playback_history h JOIN tracks t ON t.id=h.trackId
  WHERE t.unavailable=0 AND (t.externalUri IS NULL OR EXISTS (
    SELECT 1 FROM folder_sources s WHERE s.uri=t.externalUri AND s.trackId=h.trackId))`;

export function historyRepository(db, run, execute) {
  return {
    // v8 already has separate timestamps and a session key. Reserve the key
    // on start, then consume only that reservation at half duration. Existing
    // bare tokens represent previously counted sessions and need no migration.
    recordStart: (id, session, at) => execute(`INSERT INTO playback_history
      (trackId, recentAt, lastSession)
      SELECT id, ?, ? FROM tracks WHERE id=? AND unavailable=0
      ON CONFLICT(trackId) DO UPDATE SET recentAt=excluded.recentAt, lastSession=excluded.lastSession
      WHERE lastSession<>excluded.lastSession AND lastSession<>?
        AND (recentAt IS NULL OR recentAt<=excluded.recentAt)`, at, 'pending:' + session, id, session),
    recordPlay: (id, session, at) => execute(`UPDATE playback_history
      SET plays=plays+1, lastPlayedAt=?, lastSession=?
      WHERE trackId=? AND lastSession=?`, at, session, id, 'pending:' + session),
    history: recent => run(() => db.getAllAsync(recent
      ? `SELECT h.trackId, h.recentAt ${available} AND recentAt IS NOT NULL ORDER BY recentAt DESC, trackId LIMIT 100`
      : `SELECT h.trackId, h.plays ${available} AND plays>0 ORDER BY plays DESC, lastPlayedAt DESC, trackId LIMIT 100`)),
    clearHistory(scope) {
      if (scope === 'recent') return execute('UPDATE playback_history SET recentAt=NULL');
      if (scope === 'counts') return execute(`UPDATE playback_history SET plays=0, lastPlayedAt=NULL,
        lastSession=CASE WHEN substr(lastSession,1,8)='pending:' THEN substr(lastSession,9) ELSE lastSession END`);
      if (scope === 'all') return execute('DELETE FROM playback_history');
      throw new Error('Unknown history selection');
    },
  };
}
