import { jest, describe, beforeEach, afterEach } from '@jest/globals';
import {
  advance, cols, difficulties, interval, level, modes, newGame, placeFood,
  restoreGame, rows, scoreKey, snakeOptions, snakeStore, steer, swipeDirection,
} from '../src/games/snake';
import { createRound } from '../src/games/round';
import { beginWheel, moveWheel, releaseWheel } from '../src/gestures/wheel';

const first = () => 0;
const play = overrides => ({ ...newGame({}, first), phase: 'playing', ...overrides });
const paused = { ...play(), phase: 'paused' };

test('defaults and initial grid', () => {
  const game = newGame({}, first);
  expect(game).toMatchObject({ phase: 'ready', mode: 'Classic', difficulty: 'Normal', score: 0,
    body: [127, 126, 125, 124], direction: 1, food: 0 });
  expect(advance(game)).toBe(game);
  expect(snakeOptions({ mode: 7, difficulty: 'wrong' })).toEqual({ mode: 'Classic', difficulty: 'Normal' });
});

test.each([[0, -20, 0, -50], [1, 1, 40, 2], [2, 20, -2, 50], [3, -1, -60, -5]])(
  'direction %i by swipe and absolute steering', (direction, offset, x, y) => {
    const game = play({ direction: (direction + 1) % 4, body: [127, 65, 64, 63] });
    expect(swipeDirection(x, y)).toBe(direction);
    expect(advance(steer(game, direction)).body[0]).toBe(127 + offset);
  });

test('ambiguous swipes and reversal against last queued turn are ignored', () => {
  expect(swipeDirection(14, 1)).toBeNull();
  expect(swipeDirection(28, 26)).toBeNull();
  const game = play();
  expect(steer(game, 3)).toBe(game);
  const up = steer(game, -1, true);
  expect(steer(up, 2)).toBe(up);
  const right = steer(up, 1, true);
  expect(steer(right, -1, true)).toBe(right);
  const a = advance(right);
  expect(a.direction).toBe(0);
  expect(advance(a).direction).toBe(1);
  expect(advance(advance(steer(up, -1, true))).direction).toBe(3);
});

test.each([1, -1])('wheel crosses branch cut once per contact, sign %i', sign => {
  const point = degrees => [100 + 80 * Math.cos(degrees * Math.PI / 180), 100 + 80 * Math.sin(degrees * Math.PI / 180)];
  const gesture = beginWheel(...point(sign * 155), 200);
  expect(moveWheel(gesture, ...point(sign * 185), true)).toBe(0);
  expect(moveWheel(gesture, ...point(sign * 205), true)).toBe(sign);
  expect(moveWheel(gesture, ...point(sign * 270), true)).toBe(0);
  expect(releaseWheel(gesture, ...point(sign * 155))).toBeNull();
});

test('growth and random rank selection skip every occupied cell', () => {
  expect(placeFood([0, 1, 3], first)).toBe(2);
  expect(placeFood([259], () => 0.99999)).toBe(258);
  const game = advance(play({ food: 128 }), first);
  expect(game).toMatchObject({ score: 10, food: 0, body: [128, 127, 126, 125, 124] });
});

test.each([['Easy', 320, 125], ['Normal', 230, 95], ['Hard', 150, 75]])(
  '%s speeds increase every five meals until capped', (difficulty, initial, limit) => {
    const game = play({ difficulty, score: 40 });
    expect(interval(game)).toBe(initial);
    expect(level({ ...game, score: 50 })).toBe(2);
    expect(interval({ ...game, score: 50 })).toBeLessThan(initial);
    expect(interval({ ...game, score: 2200 })).toBe(limit);
  });

test.each([[0, 4, 244], [1, 39, 20], [2, 246, 6], [3, 80, 99]])(
  'boundary %i wraps only in Wrap', (direction, head, wrapped) => {
    const game = play({ direction, body: [head, 125, 126, 127] });
    expect(advance(game).phase).toBe('over');
    expect(advance({ ...game, mode: 'Wrap' }).body[0]).toBe(wrapped);
  });

test.each(modes)('self hit and departing tail in %s', mode => {
  const game = play({ mode, body: [41, 21, 22, 42] });
  expect(advance(game).body).toEqual([42, 41, 21, 22]);
  expect(advance({ ...game, body: [...game.body, 43] }).phase).toBe('over');
});

test('filling the final cell wins without looping or spawning food', () => {
  const path = Array.from({ length: rows * cols }, (_, i) =>
    Math.floor(i / cols) % 2 ? i + cols - 1 - 2 * (i % cols) : i);
  const game = play({ food: path.pop(), body: path.reverse(), score: 2550 });
  expect(restoreGame({ ...game, phase: 'paused' })).toBeTruthy();
  expect(advance(game)).toMatchObject({ phase: 'victory', food: null, score: 2560 });
});

test.each([null, { phase: 'over' }, { cols: 19 }, { rows: 12 }, { direction: 3 }, { score: 10 },
  { mode: 'bad' }, { difficulty: 'fast' }, { food: 124 }, { food: -1 }, { food: 0.5 },
  { body: [127, 126, 125, 126] }, { body: [127, 126, 125, -1] }, { body: [127, 126, 45, 44] },
])('rejects corrupted sessions %j', change => {
  expect(restoreGame(change && { ...paused, ...change })).toBeNull();
});

test('serialized scores survive a reload with six independent records and no completed session', () => {
  const db = { save: jest.fn(async () => {}) };
  const store = snakeStore(db, { scores: { 'Wrap-Hard': -1 } });
  let score = 0;
  for (const mode of modes) for (const difficulty of difficulties) {
    store.checkpoint(play({ mode, difficulty, score: score += 10, phase: 'over' }));
  }
  store.checkpoint(play({ score: 0, phase: 'over' }));
  const [key, saved] = db.save.mock.calls.at(-1);
  expect(key).toBe('snake');
  const copy = snakeStore(db, JSON.parse(JSON.stringify(saved)));
  expect(copy.session).toBeNull();
  expect(Object.values(copy.scores).sort((a, b) => a - b)).toEqual([10, 20, 30, 40, 50, 60]);
});

describe('clock and checkpoints', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  test('one clock, bounded saves, pause, restore with original rules, restart, detach', () => {
    const db = { save: jest.fn(async () => {}) };
    const store = snakeStore(db);
    const round = createRound(store, { mode: 'Wrap' }, false, first);
    const detach = round.attach(jest.fn(), jest.fn());
    round.start();
    round.start();
    jest.advanceTimersByTime(230 * 11);
    expect(round.game.body[0]).toBe(138);
    expect(db.save).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(230);
    expect(db.save).toHaveBeenCalledTimes(2);
    round.turn(1, true);
    round.pause();
    expect(jest.getTimerCount()).toBe(0);
    const saved = db.save.mock.calls.at(-1)[1];
    detach();
    const copy = createRound(snakeStore(db, saved), { mode: 'Classic', difficulty: 'Hard' }, true, first);
    expect(copy.game).toMatchObject({ phase: 'paused', turns: [], mode: 'Wrap', difficulty: 'Normal' });
    const close = copy.attach(jest.fn(), jest.fn());
    copy.start();
    jest.advanceTimersByTime(230);
    expect(copy.game.body[0]).toBe(120);
    copy.restart();
    expect(copy.game).toEqual(newGame({ mode: 'Wrap' }, first));
    copy.start();
    close();
    expect(copy.game.phase).toBe('paused');
    expect(jest.getTimerCount()).toBe(0);
  });
  test('record, loss and replay preserve best and clear the saved session', () => {
    const store = snakeStore({ save: async () => {} }, { session: { ...paused, food: 128 } });
    const round = createRound(store, {}, true, first);
    const audio = jest.fn();
    round.attach(jest.fn(), audio);
    round.start();
    jest.advanceTimersByTime(230 * 13);
    expect(audio.mock.calls).toEqual([['record'], ['over']]);
    expect(round.record).toBe(true);
    expect(store.scores[scoreKey(round.game)]).toBe(10);
    expect(store.session).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
    round.restart();
    expect(round.best).toBe(10);
    expect(round.record).toBe(false);
  });
});

test('SQLite restoration keeps record status and never overwrites the playback snapshot', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const { adapter } = require('./sqlite');
  const { repository } = require('../src/db/library');
  const sql = new DatabaseSync(':memory:');
  try {
    const db = await repository(adapter(sql));
    await db.save('playback', { current: 'track', order: ['track'], position: 12 });
    const store = snakeStore(db);
    const game = advance(play({ food: 128 }), first);
    store.checkpoint(game, 0);
    const restored = snakeStore(db, await db.read('snake'));
    const round = createRound(restored, {}, true, first);
    expect(round.record).toBe(true);
    expect(round.game.phase).toBe('paused');
    expect(round.game.body).toEqual(game.body);
    expect(await db.read('playback')).toEqual({ current: 'track', order: ['track'], position: 12 });
  } finally { sql.close(); }
});

test('sound settings clearly show unavailable on builds without the native effect bank', () => {
  const { menuRows } = require('../src/navigation/menu');
  const items = menuRows({ page: 'Game Settings' }, {}, {}, {}, [], undefined, null, { gameAudioAvailable: false });
  expect(items[0]).toMatchObject({ disabled: true, detail: 'Unavailable' });
  expect(items[1].disabled).toBe(true);
  expect(items[2]).toMatchObject({ action: 'gameHaptics', detail: 'On' });
});
