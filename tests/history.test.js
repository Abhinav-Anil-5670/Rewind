import { DatabaseSync } from 'node:sqlite';
import { jest } from '@jest/globals';
import { PlayHistory, qualification } from '../src/audio/history';
import { repository } from '../src/db/library';
import { adapter } from './sqlite';

const track = id => ({ id, filename: id + '.mp3', originalName: id, title: id, artist: 'Artist',
  album: 'Album', genre: 'Genre', size: 30, importedAt: 1 });

test('history migration from v7 preserves library data and leaves old listening totals unranked', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sql));
    await db.add(track('a'));
    await db.members(1, ['a']);
    await db.listen('a', 180);
    await db.save('settings', { touchscreen: false });
    await db.advanceLyrics('a', 250, 'embedded');
    sql.exec('DROP TABLE playback_history; PRAGMA user_version=7;');
    const upgraded = await repository(adapter(sql));
    expect(sql.prepare('PRAGMA user_version').get().user_version).toBe(8);
    expect(await upgraded.history(true)).toEqual([]);
    expect(await upgraded.history(false)).toEqual([]);
    expect(await upgraded.read('settings')).toEqual({ touchscreen: false });
    expect((await upgraded.lists())[0].ids).toEqual(['a']);
    expect((await upgraded.lyricSettings('a')).advance).toBe(250);
    expect((await upgraded.tracks())[0].listened).toBe(180);
  } finally { sql.close(); }
});

test('unique playback sessions, independent clearing, availability, cascade and stable tie order', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sql));
    for (const id of ['b', 'a', 'c']) await db.add(track(id));
    await Promise.all([db.recordPlay('a', 'one', 10), db.recordPlay('a', 'one', 10),
      db.recordPlay('b', 'two', 10), db.recordPlay('c', 'three', 20)]);
    expect((await db.history(false)).map(t => t.trackId)).toEqual(['c', 'a', 'b']);
    await db.recordPlay('b', 'four', 15);
    expect((await db.history(true)).map(t => t.trackId)).toEqual(['c', 'b', 'a']);
    expect((await db.history(false))[0]).toEqual({ trackId: 'b', plays: 2 });
    await db.recordPlay('b', 'five', 30);
    sql.exec("UPDATE tracks SET unavailable=1 WHERE id='b'");
    expect(await db.history(false)).toHaveLength(2);
    sql.exec("UPDATE tracks SET unavailable=0 WHERE id='b'");
    const reopened = await repository(adapter(sql));
    expect((await reopened.history(true))[0].trackId).toBe('b');
    expect((await reopened.history(false))[0].plays).toBe(3);
    await reopened.clearHistory('recent');
    await reopened.recordPlay('b', 'five', 30);
    expect(await reopened.history(true)).toEqual([]);
    expect((await reopened.history(false))[0].plays).toBe(3);
    await reopened.recordPlay('c', 'six', 40);
    await reopened.clearHistory('counts');
    expect(await reopened.history(false)).toEqual([]);
    expect(await reopened.history(true)).toEqual([{ trackId: 'c', recentAt: 40 }]);
    await reopened.remove(['c']);
    expect(await reopened.history(true)).toEqual([]);
    await reopened.recordPlay('b', 'seven', 50);
    await reopened.clearHistory('all');
    expect(await reopened.history(true)).toEqual([]);
    expect(await reopened.history(false)).toEqual([]);
    expect(await reopened.tracks()).toHaveLength(2);
  } finally { sql.close(); }
});

test('history caps apply after unavailable filtering', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sql));
    for (let i = 0; i < 102; i++) {
      await db.add(track(String(i)));
      await db.recordPlay(String(i), String(i), i);
    }
    sql.exec("UPDATE tracks SET unavailable=1 WHERE id='101'");
    for (const recent of [true, false]) {
      const rows = await db.history(recent);
      expect(rows).toHaveLength(100);
      expect(rows[0].trackId).toBe('100');
      expect(rows[99].trackId).toBe('1');
    }
  } finally { sql.close(); }
});

test('thresholds, checkpoint restore and clearing during a session', async () => {
  expect([0, -1, undefined, Infinity, 120, 50, 3].map(qualification)).toEqual([30, 30, 30, 30, 30, 25, 1.5]);
  const db = { recordPlay: jest.fn(async () => {}), clearHistory: jest.fn(async () => {}) };
  const h = new PlayHistory(db, jest.fn(), jest.fn());
  h.begin('a');
  h.credit('a', 29.9, 180);
  expect(db.recordPlay).not.toHaveBeenCalled();
  h.begin('a', h.session);
  h.credit('a', 0.1, 180);
  h.credit('a', 31, 180);
  await h.clear('all');
  h.credit('a', 31, 180);
  expect(db.recordPlay).toHaveBeenCalledTimes(1);
  h.begin('a');
  h.credit('a', 1, 3);
  await h.clear('counts');
  h.credit('a', 1, 3);
  expect(db.recordPlay).toHaveBeenCalledTimes(1);
  h.begin('a');
  h.credit('a', 1.5, 3);
  expect(db.recordPlay).toHaveBeenCalledTimes(2);
});
