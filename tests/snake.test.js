import { jest, describe, beforeEach, afterEach } from '@jest/globals';
import {
  advance, cols, difficulties, interval, level, modes, newGame, placeFood,
  restoreGame, rows, scoreKey, snakeOptions, snakeStore, steer, swipeDirection,
} from '../src/games/snake';
import { createRound } from '../src/games/round';
import { beginDirection, moveDirection, directions } from '../src/gestures/directions';
import { gamePreferences } from '../src/games/preferences';
import { glides, motionPaths, position } from '../src/games/motion';
import { prepareFeedback } from '../src/games/feedback';

jest.mock('react-native-reanimated', () => {
  const real = jest.requireActual('react-native-reanimated');
  return { ...real, __esModule: true, cancelAnimation: jest.fn(real.cancelAnimation) };
});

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
  const up = steer(game, 0);
  expect(steer(up, 2)).toBe(up);
  const right = steer(up, 1);
  expect(steer(right, 0)).toBe(right);
  const a = advance(right);
  expect(a.direction).toBe(0);
  expect(advance(a).direction).toBe(1);
  expect(advance(advance(steer(up, 3))).direction).toBe(3);
});

test.each([[100, 20, 'menu', 0], [180, 100, 'next', 1], [100, 180, 'play', 2], [20, 100, 'previous', 3]])(
  'quadrant %i,%i selects a single absolute key', (x, y, key, direction) => {
    const send = jest.fn();
    const touch = beginDirection(x, y, 200, send);
    moveDirection(touch, x, y, send);
    moveDirection(touch, x, y, send, true);
    expect(send.mock.calls).toEqual([[key]]);
    expect(directions[key]).toBe(direction);
  });

test.each([1, -1])('continuous slide through every quadrant with boundary hysteresis, sign %i', sign => {
  const point = degrees => [100 + 80 * Math.cos(degrees * Math.PI / 180), 100 + 80 * Math.sin(degrees * Math.PI / 180)];
  const send = jest.fn();
  const gesture = beginDirection(...point(0), 200, send);
  for (const angle of [44, 46, 44, 59, 45, 90, 155, 185, 205, 270, 359]) {
    moveDirection(gesture, ...point(angle * sign), send);
  }
  expect(send.mock.calls.flat()).toEqual(sign === 1
    ? ['next', 'play', 'previous', 'menu', 'next'] : ['next', 'menu', 'previous', 'play', 'next']);
  expect(beginDirection(100, 100, 200, send)).toBeNull();
  expect(beginDirection(201, 100, 200, send)).toBeNull();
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
    round.turn(2);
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
    expect(audio.mock.calls).toEqual([['food-record'], ['over']]);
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

test('movement is a presentation preference independent of scores and saved rules', () => {
  expect(gamePreferences().movementStyle).toBe('Smooth');
  expect(gamePreferences({ movementStyle: 'invalid' }).movementStyle).toBe('Smooth');
  const prefs = gamePreferences({ movementStyle: 'Classic Grid' });
  expect(gamePreferences(JSON.parse(JSON.stringify(prefs)))).toEqual(prefs);
  expect(glides('Smooth', true)).toBe(false);
  expect(glides('Smooth', false)).toBe(true);
  expect(glides('Classic Grid', false)).toBe(false);
  const outcomes = ['Classic Grid', 'Smooth'].map(movementStyle => {
    const game = newGame({ movementStyle }, first);
    let current = { ...game, phase: 'playing', food: 128 };
    for (let i = 0; i < 13; i++) current = advance(current, first);
    expect(current).toMatchObject({ phase: 'over', score: 10 });
    return current;
  });
  expect(outcomes[0]).toEqual(outcomes[1]);
});

test('interpolation follows each segment around corners, clamps and holds a growing tail', () => {
  const paths = motionPaths([42, 41, 21, 20], [22, 42, 41, 21, 20]);
  expect(paths.map(p => position(p, 0.5))).toEqual([
    { x: 2, y: 1.5 }, { x: 1.5, y: 2 }, { x: 1, y: 1.5 }, { x: 0.5, y: 1 }, { x: 0, y: 1 },
  ]);
  expect(position(paths[0], -1)).toEqual({ x: 2, y: 2 });
  expect(position(paths[0], 3)).toEqual({ x: 2, y: 1 });
});

test.each([[39, 20, 'x', -0.5, 19.5], [20, 39, 'x', 19.5, -0.5],
  [240, 0, 'y', -0.5, 12.5], [0, 240, 'y', 12.5, -0.5]])(
  'wrap %i to %i draws clipped copies at opposite borders', (from, to, axis, enter, leave) => {
    const [path] = motionPaths([from], [to]);
    expect(position(path, 0.5)[axis]).toBe(enter);
    expect(position(path, 0.5, true)[axis]).toBe(leave);
  });

test.each([[true, true], [true, false], [false, true], [false, false]])(
  'one apple pulse with sounds %s and haptics %s', (gameSounds, gameHaptics) => {
    const bank = { prepareGame: jest.fn(), gameEffect: jest.fn() };
    const pulse = jest.fn();
    const send = prepareFeedback({ gameSounds, gameHaptics, gameVolume: 25 }, bank, pulse);
    send('food-record');
    expect(bank.prepareGame).toHaveBeenCalledTimes(Number(gameSounds));
    expect(bank.gameEffect.mock.calls).toEqual(gameSounds ? [['food-record', 0.125]] : []);
    expect(pulse.mock.calls).toEqual(gameHaptics ? [[true]] : []);
  });

test('muted or missing and throwing feedback devices leave gameplay safe', () => {
  const fail = () => { throw Error('no hardware'); };
  const bank = { prepareGame: fail, gameEffect: fail };
  expect(() => prepareFeedback({}, bank, fail)('food')).not.toThrow();
  expect(() => prepareFeedback({}, null, fail)('over')).not.toThrow();
  const effect = jest.fn();
  prepareFeedback({ gameVolume: 0 }, { gameEffect: effect }, jest.fn())('start');
  expect(effect).not.toHaveBeenCalled();
});

describe('authoritative effects and clock', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  test('start once, silent resume and detach, no catch-up after a long stall', () => {
    const round = createRound(snakeStore({ save: async () => {} }), {}, false, first);
    const effects = jest.fn();
    const stop = round.attach(jest.fn(), effects);
    round.start();
    round.pause();
    round.start();
    const clock = jest.spyOn(performance, 'now').mockReturnValue(1500);
    try {
      jest.advanceTimersByTime(230);
      expect(round.game.phase).toBe('paused');
      expect(effects.mock.calls).toEqual([['start']]);
      stop();
      expect(jest.getTimerCount()).toBe(0);
    } finally { clock.mockRestore(); }
  });
  test.each([4, 8, 259])('apple at length %i generates one coordinated event and no restoration effects', length => {
    const path = Array.from({ length: rows * cols }, (_, i) =>
      Math.floor(i / cols) % 2 ? i + cols - 1 - 2 * (i % cols) : i);
    const session = { ...paused, score: (length - 4) * 10, body: path.slice(0, length).reverse(), food: path[length] };
    const store = snakeStore({ save: async () => {} }, { session });
    const round = createRound(store, {}, true, first);
    const effects = jest.fn();
    const stop = round.attach(jest.fn(), effects);
    round.start();
    expect(effects).not.toHaveBeenCalled();
    jest.advanceTimersByTime(interval(session));
    expect(effects.mock.calls).toEqual([[length === 259 ? 'food-victory-record' : length === 8 ? 'food-level-record' : 'food-record']]);
    stop();
    expect(jest.getTimerCount()).toBe(0);
  });
});

test('normal callback work does not add drift to successive deadlines', () => {
  jest.useFakeTimers();
  try {
    const round = createRound(snakeStore({ save: async () => {} }), { mode: 'Wrap' }, false, first);
    const samples = [];
    const stop = round.attach(game => {
      if (game.phase === 'playing') {
        samples.push(performance.now());
        jest.advanceTimersByTime(9);
      }
    }, jest.fn());
    round.start();
    jest.advanceTimersByTime(230 * 6);
    expect(samples.slice(1, 7).map((time, i) => time - samples[i])).toEqual([230, 230, 230, 230, 230, 230]);
    stop();
    expect(jest.getTimerCount()).toBe(0);
  } finally { jest.useRealTimers(); }
});

test('presentation tears down its UI clock and Classic Grid never starts a glide', async () => {
  const { render } = require('@testing-library/react-native/pure');
  const { finishes } = require('../src/theme/finishes');
  const Animated = require('react-native-reanimated');
  const SnakeBody = require('../src/games/SnakeBody').default;
  const cancel = Animated.cancelAnimation;
  const props = { cell: 10, lcd: finishes.Silver };
  try {
    const game = play({ mode: 'Wrap' });
    const view = await render(<SnakeBody game={game} smooth {...props} />);
    await view.rerender(<SnakeBody game={advance(game)} smooth {...props} />);
    cancel.mockClear();
    await view.rerender(<SnakeBody game={paused} smooth={false} {...props} />);
    expect(cancel).toHaveBeenCalled();
    cancel.mockClear();
    await view.rerender(<SnakeBody game={game} smooth={false} {...props} />);
    await view.unmount();
    expect(cancel).not.toHaveBeenCalled();
  } finally { cancel.mockClear(); }
});
