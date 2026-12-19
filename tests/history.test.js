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
    await Promise.all([play(db, 'a', 'one', 10), play(db, 'a', 'one', 10),
      play(db, 'b', 'two', 10), play(db, 'c', 'three', 20)]);
    expect((await db.history(false)).map(t => t.trackId)).toEqual(['c', 'a', 'b']);
    await play(db, 'b', 'four', 15);
    expect((await db.history(true)).map(t => t.trackId)).toEqual(['c', 'b', 'a']);
    expect((await db.history(false))[0]).toEqual({ trackId: 'b', plays: 2 });
    await play(db, 'b', 'five', 30);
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
    await play(reopened, 'c', 'six', 40);
    await reopened.clearHistory('counts');
    expect(await reopened.history(false)).toEqual([]);
    expect(await reopened.history(true)).toEqual([{ trackId: 'c', recentAt: 40 }]);
    await reopened.remove(['c']);
    expect(await reopened.history(true)).toEqual([]);
    await play(reopened, 'b', 'seven', 50);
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
      await play(db, String(i), String(i), i);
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

async function play(db, id, token, at) {
  await db.recordStart(id, token, at);
  await db.recordPlay(id, token, at);
}

test('schema 8 preserves old counts and independently commits recent starts and guarded qualifications', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sql));
    for (const id of ['a', 'b', 'c', 'd']) await db.add(track(id));
    sql.exec("INSERT INTO playback_history VALUES ('a', 1, 7, 1, 'legacy')");
    const reopened = await repository(adapter(sql));
    await reopened.recordStart('a', 'legacy', 2);
    await reopened.recordPlay('a', 'legacy', 3);
    expect(await reopened.history(true)).toEqual([{ trackId: 'a', recentAt: 1 }]);
    const ids = ['a', 'b', 'c', 'a', 'd'];
    for (const [index, id] of ids.entries()) await reopened.recordStart(id, String(index), 10 + index);
    await reopened.recordStart('a', '3', 90);
    await reopened.recordStart('a', '0', 10);
    await reopened.recordPlay('a', '0', 91);
    expect(await reopened.history(false)).toEqual([{ trackId: 'a', plays: 7 }]);
    const restored = await repository(adapter(sql));
    expect((await restored.history(true)).map(t => t.trackId)).toEqual(['d', 'a', 'c', 'b']);
    await Promise.all([restored.recordPlay('a', '3', 92), restored.recordPlay('a', '3', 93)]);
    expect((await restored.history(true))[1]).toEqual({ trackId: 'a', recentAt: 13 });
    expect(await restored.history(false)).toEqual([{ trackId: 'a', plays: 8 }]);
    await restored.clearHistory('recent');
    await restored.recordPlay('d', '4', 94);
    expect(await restored.history(true)).toEqual([]);
    expect(await restored.history(false)).toHaveLength(2);
    await restored.recordStart('c', 'later', 95);
    await restored.clearHistory('counts');
    await restored.recordPlay('c', 'later', 96);
    expect(await restored.history(false)).toEqual([]);
    expect(await restored.history(true)).toEqual([{ trackId: 'c', recentAt: 95 }]);
    await restored.recordStart('b', 'last', 97);
    await restored.clearHistory('all');
    await restored.recordPlay('b', 'last', 98);
    expect(await restored.history(false)).toEqual([]);
    expect(sql.prepare('PRAGMA integrity_check').get().integrity_check).toBe('ok');
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  } finally { sql.close(); }
});

test('only trustworthy durations qualify, including after a checkpoint or clearing just recency', async () => {
  expect([0, -1, undefined, Infinity, NaN].map(qualification)).toEqual(Array(5).fill(Infinity));
  expect([30, 60, 120, 240, 360, 600].map(qualification)).toEqual([15, 30, 60, 120, 180, 300]);
  const db = { recordStart: jest.fn(async () => {}), recordPlay: jest.fn(async () => {}),
    clearHistory: jest.fn(async () => {}) };
  const h = new PlayHistory(db, jest.fn(), jest.fn());
  h.begin('a', { id: 'a', token: 'legacy', seconds: 30, counted: true });
  h.observe('a', true, 130, 240);
  expect(db.recordStart).not.toHaveBeenCalled();
  h.begin('a');
  h.observe('a', true, 40, 0);
  h.begin('a', { ...h.session });
  h.observe('a', true, 79, 240);
  expect(db.recordPlay).not.toHaveBeenCalled();
  await h.clear('recent');
  h.observe('a', true, 1, 240);
  expect(db.recordStart).toHaveBeenCalledTimes(1);
  expect(db.recordPlay).toHaveBeenCalledTimes(1);
  await h.clear('all');
  h.observe('a', true, 120, 240);
  expect(db.recordStart).toHaveBeenCalledTimes(1);
  h.begin('a');
  h.observe('a', true, 1, 3);
  await h.clear('counts');
  h.observe('a', true, 1, 3);
  expect(db.recordPlay).toHaveBeenCalledTimes(1);
  h.begin('a');
  h.observe('a', true, 1.5, 3);
  expect(db.recordPlay).toHaveBeenCalledTimes(2);
});
