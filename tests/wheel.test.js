import { beginWheel, moveWheel, releaseWheel } from '../src/gestures/wheel';

const diameter = 200;
function point(degrees, radius = 80) {
  const angle = degrees * Math.PI / 180;
  return [100 + radius * Math.cos(angle), 100 + radius * Math.sin(angle)];
}
const start = degrees => beginWheel(...point(degrees), diameter);

test.each([[170, -166, 1], [-170, 166, -1], [0, 100, 5]])(
  'rotation from %d to %d emits %d steps', (from, to, expected) => {
    expect(moveWheel(start(from), ...point(to))).toBe(expected);
  });

test('alternating jitter does not advance and a diagonal ring tap has no command', () => {
  const touch = start(45);
  for (const a of [46, 44, 46, 45]) expect(moveWheel(touch, ...point(a))).toBe(0);
  expect(releaseWheel(touch, ...point(45))).toBeNull();
});

test('ring re-entry establishes a fresh angle and rotation consumes the release', () => {
  const touch = start(-90);
  expect(moveWheel(touch, ...point(-60))).toBe(1);
  expect(moveWheel(touch, 100, 100)).toBe(0);
  expect(moveWheel(touch, ...point(170))).toBe(0);
  expect(releaseWheel(touch, ...point(-90))).toBeNull();
});

test('a center touch can select but cannot rotate, even after moving onto the ring', () => {
  const touch = beginWheel(100, 100, diameter);
  expect(releaseWheel(touch, 101, 102)).toBe('select');
  expect(moveWheel(touch, ...point(0))).toBe(0);
  expect(moveWheel(touch, ...point(70))).toBe(0);
  expect(releaseWheel(touch, 100, 100)).toBeNull();
});

test('a radial drag below one angular step cancels MENU', () => {
  const touch = start(-90);
  expect(releaseWheel(touch, ...point(-90))).toBe('menu');
  expect(moveWheel(touch, ...point(-90, 60))).toBe(0);
  expect(releaseWheel(touch, ...point(-90))).toBeNull();
});

test('a missed center sample cannot turn a straight chord into a half revolution', () => {
  const touch = start(0);
  expect(moveWheel(touch, ...point(180))).toBe(0);
  expect(moveWheel(touch, ...point(-158))).toBe(1);
  expect(releaseWheel(touch, ...point(0))).toBeNull();
});

test('briefly leaving the ring cancels a transport tap even inside tap slop', () => {
  const touch = beginWheel(...point(0, 99), diameter);
  moveWheel(touch, ...point(0, 101));
  expect(releaseWheel(touch, ...point(0, 99))).toBeNull();
});
