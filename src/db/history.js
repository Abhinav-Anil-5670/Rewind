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
    // The playback engine serializes qualifications in arrival order. Replaying a
    // checkpoint or a duplicate callback for the same session cannot add a play.
    recordPlay: (id, session, at) => execute(`INSERT INTO playback_history
      (trackId, recentAt, plays, lastPlayedAt, lastSession)
      SELECT id, ?, 1, ?, ? FROM tracks WHERE id=? AND unavailable=0
      ON CONFLICT(trackId) DO UPDATE SET recentAt=excluded.recentAt,
        plays=plays+1, lastPlayedAt=excluded.lastPlayedAt, lastSession=excluded.lastSession
      WHERE lastSession<>excluded.lastSession`, at, at, session, id),
    history: recent => run(() => db.getAllAsync(recent
      ? `SELECT h.trackId, h.recentAt ${available} AND recentAt IS NOT NULL ORDER BY recentAt DESC, trackId LIMIT 100`
      : `SELECT h.trackId, h.plays ${available} AND plays>0 ORDER BY plays DESC, lastPlayedAt DESC, trackId LIMIT 100`)),
    clearHistory(scope) {
      if (scope === 'recent') return execute('UPDATE playback_history SET recentAt=NULL');
      if (scope === 'counts') return execute('UPDATE playback_history SET plays=0, lastPlayedAt=NULL');
      if (scope === 'all') return execute('DELETE FROM playback_history');
      throw new Error('Unknown history selection');
    },
  };
}
