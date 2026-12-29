import { jest } from '@jest/globals';
import { recentCards, recentPublisher, selectRecent } from '../src/widgets/recent';

const ids = 'abcdef'.split('').map(c => c.repeat(64));
const rows = ids.map(trackId => ({ trackId }));
function engine() {
  const byId = new Map(ids.map(id => [id, { id, uri: 'private', artwork: '../secret', cover: {} }]));
  return { catalog: { byId }, db: { history: jest.fn().mockResolvedValue(rows) },
    getState: () => ({ current: ids[1], shuffled: true }), select: jest.fn() };
}

test('cards keep SQLite order, deduplicate and omit unavailable songs and private fields', () => {
  const { catalog } = engine();
  catalog.byId.get(ids[2]).unavailable = true;
  const cards = recentCards([rows[4], ...rows], catalog);
  expect(cards.map(c => c.trackId)).toEqual([ids[4], ids[0], ids[1], ids[3]]);
  expect(cards[0]).toEqual({ trackId: ids[4], title: 'Unknown Title', artist: 'Unknown Artist', artwork: null });
  expect(recentCards([], catalog)).toEqual([]);
});

test('a delayed history result cannot resurrect cleared cards', async () => {
  const player = engine();
  const native = { publishRecent: jest.fn() };
  let resolve;
  player.db.history.mockReturnValueOnce(new Promise(done => { resolve = done; })).mockResolvedValue([]);
  const sync = recentPublisher(player, native);
  const old = sync();
  player.getState = () => ({ historyRevision: 1 });
  await sync();
  await sync();
  resolve(rows);
  await old;
  expect(native.publishRecent.mock.calls).toEqual([['[]']]);
});

test('shortcuts resolve the complete live queue once and never restart current playback', async () => {
  const player = engine();
  const tap = id => selectRecent(player, id, () => true);
  expect(await tap(ids[1])).toBe(true);
  expect(await tap(ids[5])).toBe(false);
  expect(await selectRecent(player, ids[2], () => false)).toBe(false);
  expect(await tap(ids[2])).toBe(true);
  expect(player.select.mock.calls).toEqual([[ids, ids[2], true, 'recently played']]);
  player.catalog.byId.get(ids[2]).unavailable = true;
  expect(await tap(ids[2])).toBe(false);
});

test('a clear or ranking change during shortcut validation cannot start the old song', async () => {
  const player = engine();
  const selection = selectRecent(player, ids[0], () => true);
  player.getState = () => ({ historyRevision: 1 });
  expect(await selection).toBe(false);
  expect(player.select).not.toHaveBeenCalled();
});
