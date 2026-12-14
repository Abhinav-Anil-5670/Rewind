import { Listening, formatTime } from '../src/audio/listening';
import { changeMembers, metadata, playlistName, search } from '../src/library/collections';

test('membership is unique and reordering cannot move past either end', () => {
  const ids = ['a', 'b', 'c'];
  expect(changeMembers(ids, 'a', 'up')).toBe(ids);
  expect(changeMembers(ids, 'b', 'down')).toEqual(['a', 'c', 'b']);
  expect(changeMembers(ids, 'b', 'up')).toEqual(['b', 'a', 'c']);
  expect(changeMembers(ids, 'a', 'add')).toBe(ids);
  expect(changeMembers(ids, 'b', 'remove')).toEqual(['a', 'c']);
  expect(changeMembers([], 'z', 'add')).toEqual(['z']);
});

test('playlist names are trimmed, case insensitive and checked against system names', () => {
  const lists = [{ id: 1, name: 'Favorites' }, { id: 2, name: 'Trip' }];
  for (const name of ['  ', 'QUEUE', ' favorites ', 'tRip']) expect(() => playlistName(name, lists)).toThrow();
  expect(playlistName(' TRIP ', lists, 2)).toBe('TRIP');
});

test('edits validate track number and support search by any of the three fields', () => {
  const song = metadata({ title: ' Air ', artist: 'Echo', album: ' Sky ', genre: '', trackNumber: '3' });
  expect(song).toMatchObject({ title: 'Air', genre: 'Unknown Genre', trackNumber: 3 });
  for (const query of ['air', 'CHO ', 'sKy']) expect(search([song], query)).toEqual([song]);
  expect(search([song], 'none')).toEqual([]);
  expect(() => metadata({ ...song, trackNumber: '2.5' })).toThrow();
  expect(() => metadata({ ...song, title: ' ' })).toThrow();
});

test('only continuous native playhead movement counts, excluding pauses, selections and jumps', () => {
  const meter = new Listening();
  meter.sync([{ id: 'a', listened: 2 }, { id: 'b' }]);
  meter.sample('a', 0, false, 0);
  meter.sample('a', 20, true, 5000);
  meter.sample('a', 21, true, 6000);
  meter.sample('a', 60, true, 6200);
  meter.sample('a', 60, true, 7200);
  meter.sample('a', 60.5, false, 7700);
  meter.sample('a', 60.5, false, 9700);
  meter.sample('b', 0, true, 10000);
  expect(meter.totals.get('a')).toBe(3.5);
  expect(meter.totals.get('b')).toBe(0);
  expect(meter.pending.get('a')).toBe(1.5);
  meter.sync([{ id: 'b' }]);
  expect(meter.pending.size).toBe(0);
  expect(formatTime(3721)).toBe('1h 2m');
});

test('a failed listening checkpoint keeps its delta for retry', async () => {
  const meter = new Listening();
  meter.sync([{ id: 'a' }]);
  meter.sample('a', 0, true, 0);
  meter.sample('a', 1, true, 1000);
  let errors = 0;
  meter.flush({ listen: () => Promise.reject(new Error('Disk full')) }, () => { errors++; });
  await Promise.resolve();
  expect(errors).toBe(1);
  expect(meter.pending.get('a')).toBe(1);
  const writes = [];
  meter.flush({ listen: async (...args) => writes.push(args) });
  expect(writes).toEqual([['a', 1]]);
  expect(meter.pending.size).toBe(0);
  expect(meter.totals.get('a')).toBe(1);
});
