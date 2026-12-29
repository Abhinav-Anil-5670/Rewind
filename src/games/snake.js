// Cell IDs are row-major. Directions run clockwise from north.
export const cols = 20;
export const rows = 13;
const size = cols * rows;
const speeds = { Easy: [320, 125], Normal: [230, 95], Hard: [150, 75] };
export const difficulties = Object.keys(speeds);
export const modes = ['Classic', 'Wrap'];

export function snakeOptions(saved) {
  return {
    difficulty: difficulties.includes(saved?.difficulty) ? saved.difficulty : 'Normal',
    mode: modes.includes(saved?.mode) ? saved.mode : 'Classic',
  };
}

export const scoreKey = game => game.mode + '-' + game.difficulty;
export const level = game => 1 + Math.floor(game.score / 50);

export function interval(game) {
  const [start, floor] = speeds[game.difficulty];
  return Math.max(floor, Math.round(start * 0.9 ** (level(game) - 1)));
}

function neighbor(cell, direction, mode) {
  const x = cell % cols + [0, 1, 0, -1][direction];
  const y = Math.floor(cell / cols) + [-1, 0, 1, 0][direction];
  if (mode === 'Classic' && (x < 0 || x >= cols || y < 0 || y >= rows)) return -1;
  return ((y + rows) % rows) * cols + (x + cols) % cols;
}

export function placeFood(body, random) {
  const occupied = new Set(body);
  let rank = Math.floor(random() * (size - occupied.size));
  for (let i = 0; i < size; i++) if (!occupied.has(i) && rank-- === 0) return i;
  return null;
}

export function newGame(options, random = Math.random) {
  const head = Math.floor(rows / 2) * cols + 7;
  const body = [head, head - 1, head - 2, head - 3];
  return { ...snakeOptions(options), cols, rows, body, direction: 1, food: placeFood(body, random),
    score: 0, turns: [], phase: 'ready' };
}

export function swipeDirection(dx, dy) {
  const x = Math.abs(dx), y = Math.abs(dy);
  if (Math.max(x, y) < 18 || Math.max(x, y) < Math.min(x, y) * 1.25) return null;
  return x > y ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
}

export function steer(game, input, relative = false) {
  if (game.phase !== 'playing' || game.turns.length >= 2) return game;
  const from = game.turns.at(-1) ?? game.direction;
  const next = relative ? (from + input + 4) % 4 : input;
  if (![0, 1, 2, 3].includes(next) || next % 2 === from % 2) return game;
  return { ...game, turns: [...game.turns, next] };
}

export function advance(game, random = Math.random) {
  if (game.phase !== 'playing') return game;
  const { body, food, turns } = game;
  const direction = turns[0] ?? game.direction;
  const head = neighbor(body[0], direction, game.mode);
  const grows = head === food;
  const rest = grows ? body : body.slice(0, -1);
  if (head < 0 || rest.includes(head)) return { ...game, phase: 'over', turns: [] };
  const next = [head, ...rest];
  return {
    ...game, direction, body: next, turns: turns.slice(1),
    phase: next.length === size ? 'victory' : 'playing',
    score: game.score + (grows ? 10 : 0), food: grows ? placeFood(next, random) : food,
  };
}

const validScore = n => Number.isInteger(n) && n >= 0 && n <= (size - 4) * 10 && n % 10 === 0;
const cell = n => Number.isInteger(n) && n >= 0 && n < size;

export function restoreGame(saved) {
  if (!saved || saved.phase !== 'paused' || saved.cols !== cols || saved.rows !== rows ||
    !difficulties.includes(saved.difficulty) || !modes.includes(saved.mode) ||
    ![0, 1, 2, 3].includes(saved.direction) || !validScore(saved.score)) return null;
  const { body, food, direction, mode, score, difficulty } = saved;
  if (!Array.isArray(body) || body.length !== 4 + score / 10 || !body.every(cell) ||
      !cell(food) || body.includes(food) || new Set(body).size !== body.length ||
      neighbor(body[1], direction, mode) !== body[0]) return null;
  for (let i = 2; i < body.length; i++) {
    if (![0, 1, 2, 3].some(d => neighbor(body[i], d, mode) === body[i - 1])) return null;
  }
  return { cols, rows, body, food, direction, mode, score, difficulty, turns: [], phase: 'paused' };
}

// Keep each checkpoint and its records together in one serialized SQLite state write.
export function snakeStore(db, saved, onError) {
  const scores = {};
  for (const difficulty of difficulties) for (const mode of modes) {
    const key = scoreKey({ difficulty, mode });
    const score = saved?.scores?.[key];
    scores[key] = validScore(score) ? score : 0;
  }
  let session = restoreGame(saved?.session);
  if (session) {
    const key = scoreKey(session);
    // Preserve the record that stood before this run, even after process death.
    const prior = saved.session.prior;
    if (validScore(prior) && Math.max(session.score, prior) === scores[key]) session.prior = prior;
    scores[key] = Math.max(scores[key], session.score);
  }
  let reported = false;
  return {
    scores,
    get session() { return session; },
    checkpoint(game, prior) {
      const key = scoreKey(game);
      scores[key] = Math.max(scores[key], game.score);
      session = ['over', 'victory'].includes(game.phase) ? null : { ...game, prior, phase: 'paused', turns: [] };
      db.save('snake', { scores: { ...scores }, session }).catch(() => {
        if (!reported) onError('Could not save Snake. Check available storage.');
        reported = true;
      });
    },
  };
}
