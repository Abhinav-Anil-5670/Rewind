import { changeQueue, restoreQueue, shuffleOrder, skipIndex } from '../src/audio/queue';

const all = ['a', 'b', 'c'];
const library = new Set(all);
const queue = restoreQueue({ original: all, current: 'b', position: 23 }, library);

test('round-trips a paused snapshot and drops missing songs without moving the cursor', () => {
  const stored = { ...queue, order: ['b', 'c', 'a'], shuffled: true, volume: 0, repeat: 'single' };
  const restored = restoreQueue(JSON.parse(JSON.stringify(stored)), new Set(['a', 'b']));
  expect(restored).toEqual({ ...stored, original: ['a', 'b'], order: ['b', 'a'] });
  expect(restoreQueue(stored, new Set(['c']))).toMatchObject({ current: 'c', position: 0 });
});

test('invalid snapshots and empty queues default to safe playback settings', () => {
  const state = restoreQueue({ volume: 99, position: -5, repeat: 'broken', original: [null, 'missing'] }, library);
  expect(state).toMatchObject({ order: [], current: null, volume: 1, position: 0, repeat: 'none' });
  expect(skipIndex(state, 1)).toBe(-1);
  expect(restoreQueue(null, library).current).toBeNull();
});

test('shuffle moves the current track to the front and contains every song once', () => {
  expect(shuffleOrder(all, 'b', () => 0)).toEqual(['b', 'c', 'a']);
  expect(shuffleOrder(['a'], 'a')).toEqual(['a']);
  expect(shuffleOrder(all, null, () => 0).sort()).toEqual(all);
});

test('manual skips advance through repeat-one and wrap only on repeat-all', () => {
  expect(skipIndex({ ...queue, repeat: 'single' }, 1)).toBe(2);
  expect(skipIndex({ ...queue, current: 'c' }, 1)).toBe(-1);
  expect(skipIndex({ ...queue, current: 'c', repeat: 'all' }, 1)).toBe(0);
  expect(skipIndex({ ...queue, current: 'a', repeat: 'all' }, -1)).toBe(2);
  expect(skipIndex({ order: ['a'], current: 'a', repeat: 'all' }, 1)).toBe(0);
});

test('editing the queue preserves a unique order and safely removes the playing item', () => {
  expect(changeQueue(queue, 'a', 'next').order).toEqual(['b', 'a', 'c']);
  expect(changeQueue(queue, 'a', 'append').order).toEqual(['b', 'c', 'a']);
  const removed = changeQueue(queue, 'b', 'remove');
  expect(removed).toMatchObject({ current: 'c', order: ['a', 'c'], original: ['a', 'c'] });
  expect(changeQueue({ current: 'a', order: ['a'], original: ['a'] }, 'a', 'remove').current).toBeNull();
});

test('appending to an empty queue and removing its tail keep a valid selection', () => {
  const empty = restoreQueue(null, library);
  const first = changeQueue(empty, 'b', 'append');
  expect(first).toMatchObject({ original: ['b'], order: ['b'], current: 'b' });
  const tail = changeQueue({ ...queue, current: 'c' }, 'c', 'remove');
  expect(tail).toMatchObject({ original: ['a', 'b'], order: ['a', 'b'], current: 'b' });
});
