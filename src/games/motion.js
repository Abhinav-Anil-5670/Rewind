import { cols, rows } from './snake';

export const styles = ['Classic Grid', 'Smooth'];
export const movementStyle = saved => saved === styles[0] ? saved : styles[1];
export const glides = (choice, reduced) => !reduced && movementStyle(choice) === 'Smooth';

// Each segment travels into its predecessor's cell. A new tail holds still.
// Across a seam the incoming copy starts just outside the clipped field.
export function motionPaths(before, after) {
  return after.map((to, index) => {
    const from = before[index] ?? to;
    const x = to % cols, y = Math.floor(to / cols);
    const dx = from % cols - x, dy = Math.floor(from / cols) - y;
    const wrapX = Math.abs(dx) > 1 ? Math.sign(dx) * cols : 0;
    const wrapY = Math.abs(dy) > 1 ? Math.sign(dy) * rows : 0;
    return { x, y, dx: dx - wrapX, dy: dy - wrapY, wrapX, wrapY };
  });
}

export function position(path, progress, copy = false) {
  'worklet';
  const remaining = 1 - Math.max(0, Math.min(progress, 1));
  return {
    x: path.x + path.dx * remaining + (copy ? path.wrapX : 0),
    y: path.y + path.dy * remaining + (copy ? path.wrapY : 0),
  };
}
