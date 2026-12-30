export const repeats = ['none', 'all', 'single'];
export const repeatLabels = { none: 'Off', all: 'All', single: 'One' };
export const clamp = (value, max) => Math.max(0, Math.min(max, value));

export function shuffleOrder(ids, first, random = Math.random) {
  const rest = ids.filter(id => id !== first);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return first ? [first, ...rest] : rest;
}

export function restoreQueue(saved, library) {
  const valid = ids => [...new Set(Array.isArray(ids) ? ids.filter(id => library.has(id)) : [])];
  const original = valid(saved?.original);
  const members = new Set(original);
  const shuffled = saved?.shuffled === true;
  const persisted = valid(saved?.order).filter(id => members.has(id));
  const order = shuffled && persisted.length === original.length ? persisted : original;
  const current = members.has(saved?.current) ? saved.current : order[0] ?? null;
  return {
    original, order, current, shuffled,
    // Old snapshots stored Off even if the listener never touched Repeat.
    repeatAutomatic: saved?.repeatAutomatic === true ||
      (saved?.repeatAutomatic !== false && !['all', 'single'].includes(saved?.repeat)),
    repeat: repeats.includes(saved?.repeat) ? saved.repeat : 'none',
    volume: Number.isFinite(saved?.volume) ? clamp(saved.volume, 1) : 1,
    position: current && current === saved?.current && Number.isFinite(saved.position)
      ? Math.max(0, saved.position) : 0,
  };
}

export function changeQueue(queue, id, action) {
  const { current } = queue;
  if (id === current && action !== 'remove') return queue;
  function edit(ids) {
    const result = ids.filter(item => item !== id);
    if (action === 'next') result.splice(result.indexOf(current) + 1, 0, id);
    if (action === 'append') result.push(id);
    return result;
  }
  const order = edit(queue.order);
  const index = queue.order.indexOf(current);
  return {
    ...queue, order, original: edit(queue.original),
    current: id === current || !current ? order[Math.max(0, index)] ?? order.at(-1) ?? null : current,
  };
}

export function skipIndex({ order, current, repeat }, direction, playable = () => true) {
  const start = order.indexOf(current);
  if (start < 0) return -1;
  let index = start;
  // Visit each candidate at most once, including a one-song Repeat All wrap.
  for (let i = 0; i < order.length; i++) {
    index += direction;
    if (index < 0 || index >= order.length) {
      if (repeat !== 'all') break;
      index = direction > 0 ? 0 : order.length - 1;
    }
    if (playable(order[index])) return index;
  }
  return -1;
}
