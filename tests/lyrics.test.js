import { jest } from '@jest/globals';
import { DatabaseSync } from 'node:sqlite';
import { adapter } from './sqlite';
import { repository } from '../src/db/library';
import { activeLine, embeddedCues, parseLrc } from '../src/lyrics/timing';
import { createLimiter, loadLyrics, validProject } from '../src/lyrics/service';

test('fractional, repeated, Unicode and offset timestamps sort and seek in either direction', () => {
  const cues = parseLrc('[00:05.125][00:01.5]夜\r\n[00:03.02]Third\n[offset:+100]\n[00:04]');
  expect(cues.map(c => c.timeMs)).toEqual([1400, 2920, 3900, 5025]);
  expect([0, 1.4, 5.1, 4, 3, 3, 0].map(t => activeLine(cues, t))).toEqual([-1, 0, 3, 2, 1, 1, -1]);
  expect(activeLine(cues, 1.3, 100)).toBe(0);
  expect(parseLrc('[offset:-120]\n[00:00:01]Hi')[0].timeMs).toBe(130);
});

test('rejects malformed, unbounded, plain, blank and out of range data', () => {
  for (const data of [null, 1, 'text', '[00:22]', '[00:80]x', '[00:0.5]x', '[00:01.2222]x',
    '[00:55]Late', '[00:01]'.repeat(500) + 'x'.repeat(2000)]) expect(parseLrc(data, 30)).toEqual([]);
  expect(parseLrc('[00:01]\n[00:01]First\n[00:01]Second')).toEqual([{ timeMs: 1000, text: 'First\nSecond' }]);
});

test('content outranks field names and only timed SYLT lyrics are eligible', () => {
  const sylt = { kind: 'sylt', contentType: 1, entries: [{ timeMs: 3, text: 'A' }, { text: 'B' }] };
  expect(embeddedCues([{ text: 'plain' }, sylt])).toEqual([{ timeMs: 3, text: 'A' }]);
  expect(embeddedCues([{ ...sylt, contentType: 4 }, { kind: 'plain', text: '[00:01]OK' }])[0].text).toBe('OK');
});

const track = { id: 't', title: 'A & B', artist: 'First; Second', album: 'Demo' };
const record = { trackName: track.title, artistName: 'First, Second', albumName: 'Demo',
  duration: 60, syncedLyrics: '[00:00.5]Synthetic' };
function response(data, status = 200) {
  return { ok: status === 200, status, json: async () => data,
    headers: { get: key => key === 'Retry-After' ? '3' : 'application/json' } };
}
function setup() {
  const controller = new AbortController();
  const args = { track, duration: 60, signal: controller.signal, limit: createLimiter(),
    project: 'https://lrclib.net/docs', request: jest.fn(async () => response(record)),
    network: jest.fn(async () => ({ isConnected: true })),
    db: { embedded: async () => ({ lyrics: [{ text: 'Plain' }] }), lyricSettings: async () => null,
      cacheLyrics: jest.fn(async () => {}) } };
  return { args, controller };
}

test('unconfigured, invalid and offline clients never send metadata', async () => {
  const { args } = setup();
  for (const project of ['', 'http://localhost', 'https://example.com', 'https://user:pass@lrclib.net']) {
    expect(validProject(project)).toBe(false);
    expect((await loadLyrics({ ...args, project })).status).toBe('missing');
  }
  args.network.mockResolvedValue({ isInternetReachable: false });
  expect((await loadLyrics(args)).status).toBe('offline');
  expect(args.request).not.toHaveBeenCalled();
});

test('LRCLIB cache beats embedded and network, edits invalidate and delete cascades', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sql));
    const { args } = setup();
    await db.add({ ...track, filename: 't.mp3', originalName: 't.mp3', size: 400, importedAt: 1, genre: 'Demo' });
    args.db = db;
    args.readFile = async () => [];
    await db.advanceLyrics('t', 150);
    expect(await loadLyrics(args)).toMatchObject({ status: 'ready', advance: 0, source: 'lrclib' });
    const [url, options] = args.request.mock.calls[0];
    expect(url).toBe('https://lrclib.net/api/get?track_name=A%20%26%20B&artist_name=First%2C%20Second&album_name=Demo&duration=60');
    expect(options.headers['Lrclib-Client']).toContain('Rewind v');
    args.db = await repository(adapter(sql));
    expect((await loadLyrics(args)).cues[0].text).toBe('Synthetic');
    args.readFile = async () => [{ text: '[00:01]Local' }];
    expect((await loadLyrics(args)).cues[0].text).toBe('Synthetic');
    expect(args.network).toHaveBeenCalledTimes(1);
    args.readFile = async () => [];
    args.track = { ...track, album: 'Live' };
    args.network.mockResolvedValue({ isConnected: false });
    expect((await loadLyrics(args)).status).toBe('offline');
    await db.remove(['t']);
    expect(await db.lyricSettings('t')).toBeFalsy();
  } finally { sql.close(); }
});

test.each([{ duration: 63 }, { trackName: 'A & B (Live)' }, { artistName: 'First' },
  { albumName: 'Demo Deluxe' }, { syncedLyrics: 'plain' }])('rejects mismatched or untimed results %j', async patch => {
  const { args } = setup();
  args.request.mockResolvedValue(response({ ...record, ...patch }));
  expect((await loadLyrics(args)).status).toBe('missing');
  expect(args.db.cacheLyrics).not.toHaveBeenCalled();
});

test('404, server failure and explicit instrumental are distinct', async () => {
  for (const [status, outcome] of [[404, 'missing'], [500, 'error'], [200, 'instrumental']]) {
    const { args } = setup();
    args.request.mockResolvedValue(response({ ...record, instrumental: true, syncedLyrics: null }, status));
    expect((await loadLyrics(args).catch(() => ({ status: 'error' }))).status).toBe(outcome);
  }
});

test('aborted late response never commits', async () => {
  const { args, controller } = setup();
  args.request.mockImplementation(async (_, { signal }) => {
    controller.abort();
    expect(signal.aborted).toBe(true);
    return response(record);
  });
  expect(await loadLyrics(args)).toBeUndefined();
  expect(args.db.cacheLyrics).not.toHaveBeenCalled();
});

test('timeout aborts and rate limits prevent retries even after switching songs', async () => {
  jest.useFakeTimers();
  try {
    const { args } = setup();
    args.request.mockImplementationOnce(() => new Promise(() => {}));
    const pending = expect(loadLyrics(args)).rejects.toThrow('Timeout');
    await jest.advanceTimersByTimeAsync(9100);
    await pending;
    expect(args.request.mock.calls[0][1].signal.aborted).toBe(true);
    args.request.mockResolvedValueOnce(response(null, 429));
    const throttled = expect(loadLyrics(args)).rejects.toThrow();
    await jest.advanceTimersByTimeAsync(100);
    expect(args.request).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(500);
    expect(args.request).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(100);
    await throttled;
    await expect(loadLyrics(args)).rejects.toThrow('Retry later');
    expect(args.request).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(4000);
    expect((await loadLyrics(args)).status).toBe('ready');
  } finally { jest.useRealTimers(); }
});

test('unknown connectivity never transmits track metadata', async () => {
  const { args } = setup();
  args.network.mockResolvedValue({});
  expect(await loadLyrics(args)).toMatchObject({ status: 'offline' });
  expect(args.request).not.toHaveBeenCalled();
});

test('even a late overload response protects the shared rate limit without committing lyrics', async () => {
  const { args, controller } = setup();
  args.request.mockImplementationOnce(async () => {
    controller.abort();
    return response(null, 503);
  });
  expect(await loadLyrics(args)).toBeUndefined();
  const next = setup().args;
  await expect(loadLyrics({ ...next, limit: args.limit })).rejects.toThrow('Retry later');
  expect(next.request).not.toHaveBeenCalled();
  expect(args.db.cacheLyrics).not.toHaveBeenCalled();
});

test('a live result outranks embedded text and keeps timing offsets separate', async () => {
  const { args } = setup();
  const sql = new DatabaseSync(':memory:');
  try {
    args.db = await repository(adapter(sql));
    await args.db.add({ ...track, filename: 't.mp3', originalName: 't.mp3', size: 4, importedAt: 1, genre: 'Demo' });
    args.readFile = async () => [{ text: '[00:00]Local' }];
    await args.db.advanceLyrics('t', 400);
    args.network.mockResolvedValueOnce({ isConnected: false });
    expect(await loadLyrics(args)).toMatchObject({ source: 'embedded', advance: 400 });
    expect(await loadLyrics(args)).toMatchObject({ source: 'lrclib', advance: 0 });
    await args.db.advanceLyrics('t', -200, 'lrclib');
    args.network.mockRejectedValue(new Error('offline'));
    expect(await loadLyrics(args)).toMatchObject({ source: 'lrclib', advance: -200 });
    expect(args.request).toHaveBeenCalledTimes(1);
  } finally { sql.close(); }
});

test.each([404, 500, 429, 200])('embedded fallback on provider miss or failure %i', async status => {
  const { args } = setup();
  args.db.embedded = async () => ({ lyrics: [{ text: '[00:00]Fallback' }] });
  args.request.mockResolvedValueOnce(response({ ...record, syncedLyrics: 'untimed' }, status));
  expect(await loadLyrics(args)).toMatchObject({ source: 'embedded', status: 'ready' });
  if (status === 404) {
    expect((await loadLyrics(args)).source).toBe('embedded');
    expect(args.request).toHaveBeenCalledTimes(1);
    expect((await loadLyrics({ ...args, refresh: true })).source).toBe('lrclib');
  }
});

test('schema 6 offsets survive upgrade and remain separate from new online adjustments', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    sql.exec(`CREATE TABLE lyric_settings (trackId TEXT PRIMARY KEY, signature TEXT, lrc TEXT, advance INTEGER);
      INSERT INTO lyric_settings VALUES ('local',NULL,NULL,250),('cached','known','[00:00]Test',-150);
      PRAGMA user_version = 6;`);
    const db = await repository(adapter(sql));
    expect(await db.lyricSettings('local')).toMatchObject({ advance: 250, onlineAdvance: 0 });
    expect(await db.lyricSettings('cached')).toMatchObject({ lrc: '[00:00]Test', onlineAdvance: -150 });
    expect(sql.prepare('PRAGMA user_version').get().user_version).toBe(7);
  } finally { sql.close(); }
});
