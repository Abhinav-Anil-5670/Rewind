import { advance, interval, newGame, scoreKey, steer } from './snake';

// Only the display subscribes. Inputs queue synchronously between moves, with
// one pending timeout and no elapsed-time catch-up after a stall.
export function createRound(store, options, resume, random = Math.random) {
  let game = resume && store.session ? store.session : newGame(options, random);
  let previous = game.prior ?? store.scores[scoreKey(game)];
  let timer, notify, effect, moves = 0;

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
  function schedule() {
    const delay = interval(game);
    const due = Date.now() + delay;
    timer = setTimeout(() => {
      if (game.phase !== 'playing' || !notify) return;
      if (Date.now() - due > 500) return pause();
      const score = game.score;
      game = advance(game, random);
      const ended = game.phase !== 'playing';
      const record = score <= previous && game.score > previous;
      if (++moves >= 12 || ended || record || (score !== game.score && moves >= 4)) save();
      notify(game);
      if (!ended) schedule();
      if (ended) effect(game.phase);
      else if (score !== game.score) effect(record ? 'record' : 'food');
    }, delay);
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
      game = { ...game, phase: 'playing' };
      save();
      notify(game);
      schedule();
    },
    restart() {
      pause();
      game = newGame(game, random);
      previous = store.scores[scoreKey(game)];
      save();
      notify(game);
    },
    turn(input, relative) {
      const next = steer(game, input, relative);
      if (next === game) return false;
      game = next;
      return true;
    },
  };
}
