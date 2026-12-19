import { deviceLayout } from '../src/components/DeviceShell';
import { menuRowHeight, revealOffset } from '../src/components/MenuList';
import { frame, menuRows, stackReducer } from '../src/navigation/menu';

test.each([[320, 520], [390, 740], [430, 850], [768, 980]])(
  'screen and wheel fit a %d by %d usable viewport', (w, h) => {
    const { screenWidth, screenHeight, wheelSize } = deviceLayout(w, h);
    expect(screenWidth).toBeLessThan(w);
    expect(wheelSize).toBeLessThan(w);
    expect(screenHeight + wheelSize + 24).toBeLessThan(h);
  });

test('the selected row is revealed on either side of the viewport', () => {
  expect(revealOffset(11, 150, 44, 0)).toBe(378);
  expect(revealOffset(10, 150, 44, 378)).toBe(378);
  expect(revealOffset(2, 150, 44, 378)).toBe(88);
});

test('steps clamp and Home restores the original root selection', () => {
  const stack = [frame()];
  const end = stackReducer(stack, { type: 'select', steps: 80, count: 6 });
  expect(end[0].index).toBe(5);
  const settings = stackReducer(end, { type: 'open', frame: frame('Settings'), index: 5 });
  expect(stackReducer(settings, { type: 'home' })).toEqual(end);
  expect(stackReducer(end, { type: 'select', steps: -80, count: 6 })).toEqual(stack);
});

test('short displays fit whole Home rows and retain a scrollable selection', () => {
  const height = 133;
  const row = menuRowHeight(height, 6, 32, true);
  expect(row * 4).toBeCloseTo(height);
  expect(revealOffset(5, height, row, 0)).toBeCloseTo(row * 2);
  expect(menuRowHeight(264, 6, 32, true)).toBe(44);
  expect(menuRowHeight(240, 2, 44, false)).toBe(44);
});

test('editing album tags retargets the parent album and selected cover', () => {
  const stack = [frame(), frame('Cover Flow'), frame('Album', 'old'), frame('Track', 'id')];
  const tags = { artist: 'New', album: 'Day', genre: 'Jazz' };
  const edited = stackReducer(stack, { type: 'edited', tags });
  expect(edited).toHaveLength(3);
  expect(edited[1].selected).toEqual(JSON.stringify(['new', 'day']));
  expect(edited[2]).toMatchObject({ page: 'Album', title: 'Day', id: edited[1].selected });
});

test.each([[320, 520], [360, 600], [393, 730], [412, 890]])(
  'reserves room for normal playback details without shrinking the wheel at %d x %d', (w, h) => {
    const { screenHeight, wheelSize } = deviceLayout(w, h);
    expect(wheelSize).toBe(Math.round(Math.min(w * 0.72, h * 0.44)));
    const controls = screenHeight - 18 < 261 ? 103 : 123;
    expect(screenHeight - 18 - 45 - controls).toBeGreaterThanOrEqual(80);
  });

test('Music skips genre browsing and wheel movement clamps to the revised list', () => {
  const music = frame('Music');
  const rows = menuRows(music, {}, { available: [], tracks: [] }, {});
  expect(rows.map(row => row.title)).toEqual([
    'Artists', 'Albums', 'All Songs', 'Recently Added', 'Recently Played', 'Most Played', 'Search', 'Choose Music Folder', 'Import Music',
  ]);
  const ids = rows.map(row => row.id);
  const turn = (stack, steps) => stackReducer(stack, { type: 'select', steps, count: ids.length, ids });
  const recent = turn([music], 3);
  expect(recent[0].selected).toBe('Recently Added');
  expect(turn(recent, 1)[0].selected).toBe('Recently Played');
  expect(turn(recent, 2)[0].selected).toBe('Most Played');
  expect(turn(recent, 50)[0]).toMatchObject({ index: 8, selected: 'import' });
  expect(turn(recent, -50)[0].index).toBe(0);
});
