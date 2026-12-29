// Coordinates and thresholds are in logical pixels. Positive angles run clockwise on screen.
const STEP = Math.PI / 10;
const TAP_SLOP = 8;

function sample(x, y, diameter) {
  if (!(diameter > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return { angle: null, key: null };
  const dx = x - diameter / 2;
  const dy = y - diameter / 2;
  const radius = Math.hypot(dx, dy) / (diameter / 2);
  const angle = Math.atan2(dy, dx);
  if (radius > 1) return { angle: null, key: null };
  if (radius <= 0.37) return { angle: null, key: 'select' };
  const sector = Math.round(angle / (Math.PI / 2));
  const key = ['next', 'play', 'previous', 'menu'][(sector + 4) % 4];
  return { angle, key: Math.abs(angle - sector * Math.PI / 2) < Math.PI / 7 ? key : null };
}

export function beginWheel(x, y, diameter) {
  const { key, angle } = sample(x, y, diameter);
  return { x, y, lastX: x, lastY: y, diameter, key, last: angle, ring: angle !== null, remainder: 0, dragged: false };
}

// Mutates only the current touch session. React receives whole menu steps.
export function moveWheel(touch, x, y, steering = false) {
  const { angle } = sample(x, y, touch.diameter);
  if (Math.hypot(x - touch.x, y - touch.y) > TAP_SLOP) touch.dragged = true;
  const last = touch.last;
  const fromX = touch.lastX - touch.diameter / 2;
  const fromY = touch.lastY - touch.diameter / 2;
  const dx = x - touch.lastX;
  const dy = y - touch.lastY;
  touch.lastX = x;
  touch.lastY = y;
  touch.last = angle;
  if (touch.ring && angle === null) touch.dragged = true;
  if (!touch.ring || angle === null || last === null) {
    touch.remainder = 0;
    return 0;
  }
  // A dropped move event can hide a straight pass through the center.
  // Reject the chord before it becomes a burst of half a turn.
  const projection = -(fromX * dx + fromY * dy) / (dx * dx + dy * dy);
  if (projection > 0 && projection < 1 &&
      Math.hypot(fromX + projection * dx, fromY + projection * dy) <= touch.diameter * 0.185) {
    touch.remainder = 0;
    touch.dragged = true;
    return 0;
  }
  const delta = angle - last;
  touch.remainder += Math.atan2(Math.sin(delta), Math.cos(delta));
  // One deliberate arc per contact, even across ±π or coalesced events.
  if (steering) {
    if (touch.turned || Math.abs(touch.remainder) < Math.PI * 2 / 9) return 0;
    touch.turned = touch.dragged = true;
    return Math.sign(touch.remainder);
  }
  const steps = Math.trunc(touch.remainder / STEP);
  if (steps) {
    touch.dragged = true;
    touch.remainder -= steps * STEP;
  }
  return steps || 0;
}

export function releaseWheel(touch, x, y) {
  if (touch.dragged || Math.hypot(x - touch.x, y - touch.y) > TAP_SLOP) return null;
  return sample(x, y, touch.diameter).key === touch.key ? touch.key : null;
}
