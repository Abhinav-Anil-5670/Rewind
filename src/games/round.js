import { advance, interval, level, newGame, scoreKey, steer } from './snake';

// Only the display subscribes. Inputs queue synchronously between moves, with
// one pending timeout and no elapsed-time catch-up after a stall.
export function createRound(store, options, resume, random = Math.random) {
  let game = resume && store.session ? store.session : newGame(options, random);
  let previous = game.prior ?? store.scores[scoreKey(game)];
  let timer, notify, effect, due, moves = 0;

  function save() {
    moves = 0;
    store.checkpoint(game, previous);
  }
  function pause() {
    if (game.phase !== 'playing') return;
    clearTimeout(timer);
    game = { ...game, phase: 'paused', turns: [] };
    save();
    notify?.(game);
  }
  function schedule(reset = false) {
    const delay = interval(game);
    const now = performance.now();
    // Advance the deadline, never accumulating ordinary callback latency.
    // If the next move would be compressed by a stall, rebase instead.
    due = reset || now - due > delay / 2 ? now + delay : due + delay;
    timer = setTimeout(function move() {
      if (game.phase !== 'playing' || !notify) return;
      const late = performance.now() - due;
      if (late < -1) {
        timer = setTimeout(move, -late);
        return;
      }
      if (late > 500) return pause();
      const before = game;
      const score = game.score;
      game = advance(game, random);
      const ended = game.phase !== 'playing';
      const record = score <= previous && game.score > previous;
      if (++moves >= 12 || ended || record || (score !== game.score && moves >= 4)) save();
      if (!ended) schedule();
      notify(game);
      if (score !== game.score) {
        // Always one apple event, even on the last free square.
        const milestone = ended ? '-victory' : level(before) !== level(game) ? '-level' : '';
        effect('food' + milestone + (record ? '-record' : ''));
      } else if (ended) effect('over');
    }, Math.max(0, due - now));
  }
  return {
    get game() { return game; },
    get best() { return Math.max(previous, game.score); },
    get record() { return game.score > previous; },
    attach(render, feedback) {
      notify = render;
      effect = feedback;
      return () => {
        notify = effect = null;
        pause();
      };
    },
    pause,
    start() {
      if (!notify || !['ready', 'paused'].includes(game.phase)) return;
      if (game.phase === 'ready') effect('start');
      game = { ...game, phase: 'playing' };
      schedule(true);
      save();
      notify(game);
    },
    restart() {
      pause();
      game = newGame(game, random);
      previous = store.scores[scoreKey(game)];
      save();
      notify(game);
    },
    turn(input) {
      const next = steer(game, input);
      if (next === game) return false;
      game = next;
      return true;
    },
  };
}
