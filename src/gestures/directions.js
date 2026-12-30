// Wheel keys are also used by accessibility actions. Keep their meaning absolute.
export const directions = { menu: 0, next: 1, play: 2, previous: 3 };

function quadrant(x, y, diameter, previous) {
  const dx = x - diameter / 2, dy = y - diameter / 2;
  const r = Math.hypot(dx, dy) / diameter;
  if (!(r > 0.185 && r <= 0.5)) return null;
  // Require ~6 degrees of travel past a diagonal before changing sectors.
  if (previous && Math.abs(Math.abs(dx) - Math.abs(dy)) < r * diameter * 0.15) return previous;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'next' : 'previous') : (dy > 0 ? 'play' : 'menu');
}

export function beginDirection(x, y, diameter, send) {
  const key = quadrant(x, y, diameter);
  if (!key) return null;
  // Only a contact starting on MENU can become a hold. A sliding entry is instant.
  const touch = { key, x, y, diameter, pending: key === 'menu' };
  if (!touch.pending) send(key);
  return touch;
}

export function moveDirection(touch, x, y, send, release = false) {
  const key = quadrant(x, y, touch.diameter, touch.key);
  if (!key) {
    touch.pending = false;
    return;
  }
  if (touch.pending && (release || key !== touch.key || Math.hypot(x - touch.x, y - touch.y) > 10)) {
    touch.pending = false;
    send('menu');
  }
  if (key !== touch.key) {
    touch.key = key;
    send(key);
  }
}
