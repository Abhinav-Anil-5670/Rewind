import { jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { FlatList } from 'react-native';
import { createRef } from 'react';
import MenuList from '../src/components/MenuList';
import { finishes } from '../src/theme/finishes';
import { adjustmentSteps, clickTrain } from '../src/audio/clicks';
import { menuRows } from '../src/navigation/menu';
import { buildCatalog } from '../src/library/catalog';

test('multi-step ticks are spaced, bidirectional, bounded and cancelled on disposal', () => {
  jest.useFakeTimers();
  try {
    const play = jest.fn();
    const sound = clickTrain(play);
    sound.step(3);
    sound.step(-2);
    sound.step(0);
    expect(play).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(90);
    expect(play).toHaveBeenCalledTimes(5);
    sound.step(7);
    sound.close();
    jest.runAllTimers();
    expect(play).toHaveBeenCalledTimes(6);
  } finally { jest.useRealTimers(); }
});

test.each([[1, 2, 0.05, 0, 1, 0], [0.9, 5, 0.05, 0, 1, 2],
  [9, 4, 5, 0, 10, 1], [-4900, -4, 100, -5000, 5000, 1]])(
  'only count meaningful wheel increments from %s by %s', (value, delta, unit, min, max, expected) => {
    expect(adjustmentSteps(value, delta, unit, min, max)).toBe(expected);
  });

const tracks = Array.from({ length: 2000 }, (_, n) => ({
  title: 'Track ' + String(n).padStart(4, '0'), id: String(n), artist: 'A', album: 'B',
}));
const catalog = buildCatalog(tracks);
const songs = menuRows({ page: 'Songs' }, {}, catalog, {});
const options = { finish: finishes.Silver, index: 0, reduced: true };

test('only playable rows get a triangle, current marker remains and categories retain arrows', async () => {
  const rows = [songs[0], { ...songs[1], action: 'membership' }, { ...songs[2], action: 'options' },
    { id: 'album', title: 'B', destination: { page: 'Album' } }];
  await render(<MenuList {...options} rows={rows} current="0" />);
  expect(screen.getAllByTestId('song-play')).toHaveLength(1);
  expect(screen.getAllByTestId('category-arrow')).toHaveLength(1);
  expect(screen.getByText('♪')).toBeOnTheScreen();
});

test('2,000 rows retain a touch viewport across playback, reindex and layout until a wheel request', async () => {
  const spy = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const menuRef = createRef();
  const props = { ...options, rows: songs, menuRef };
  try {
    const view = await render(<MenuList {...props} current="0" />);
    const list = screen.getByTestId('menu-list');
    const layout = { width: 320, height: 220 };
    await fireEvent(list, 'layout', { nativeEvent: { layout } });
    await fireEvent(list, 'scrollBeginDrag', { nativeEvent: {} });
    await fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 44000 },
      contentSize: { width: 320, height: 88000 }, layoutMeasurement: layout } });
    await fireEvent(list, 'scrollEndDrag', { nativeEvent: {} });
    const anchor = menuRef.current.snapshot();
    expect(Number(anchor.id)).toBeGreaterThan(500);
    for (let n = 1; n <= 20; n++) {
      await view.rerender(<MenuList {...props} current={String(n)} />);
    }
    const changed = [...songs];
    changed[0] = { ...songs[0], title: 'Updated' };
    await view.rerender(<MenuList {...props} rows={changed} index={2} current="21" />);
    expect(spy).not.toHaveBeenCalled();
    expect(menuRef.current.snapshot()).toEqual(anchor);
    expect(menuRef.current.wheelStart()).toBe(Math.ceil(Number(anchor.id) + anchor.fraction));
    await view.rerender(<MenuList {...props} index={1400} reveal={{}} />);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].offset).toBeGreaterThan(44000);
  } finally { spy.mockRestore(); }
});

test('an idle list preserves its visible anchor on insertion and return', async () => {
  const spy = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const menuRef = createRef();
  const props = { ...options, rows: songs, menuRef, viewport: { id: '400', fraction: 0.25 } };
  try {
    const view = await render(<MenuList {...props} />);
    await fireEvent(screen.getByTestId('menu-list'), 'layout', { nativeEvent: { layout: { width: 320, height: 220 } } });
    await fireEvent(screen.getByTestId('menu-list'), 'contentSizeChange', 320, 150000);
    expect(menuRef.current.snapshot().id).toBe('400');
    const inserted = [{ ...songs[0], id: 'new' }, ...songs];
    await view.rerender(<MenuList {...props} rows={inserted} index={1} />);
    expect(menuRef.current.snapshot().id).toBe('400');
    expect(spy).toHaveBeenCalledTimes(2);
  } finally { spy.mockRestore(); }
});

test('deep entry reveals the selected song once and a drag cancels pending initial positioning', async () => {
  const spy = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  const props = { ...options, menuRef: createRef(), rows: songs, index: 1800, current: '1800' };
  const layout = { nativeEvent: { layout: { width: 320, height: 220 } } };
  try {
    const view = await render(<MenuList {...props} />);
    await fireEvent(screen.getByTestId('menu-list'), 'layout', layout);
    await fireEvent(screen.getByTestId('menu-list'), 'contentSizeChange', 320, 88000);
    expect(spy).not.toHaveBeenCalled();
    await fireEvent(screen.getByTestId('menu-list'), 'contentSizeChange', 320, 150000);
    expect(spy).toHaveBeenCalledWith({ offset: expect.any(Number), animated: false });
    expect(Number(props.menuRef.current.snapshot().id)).toBeGreaterThanOrEqual(1795);
    expect(props.menuRef.current.wheelStart()).toBe(1800);
    await view.rerender(<MenuList {...props} playing current="1801" />);
    expect(spy).toHaveBeenCalledTimes(1);
    await view.rerender(<MenuList key="new" {...props} />);
    await fireEvent(screen.getByTestId('menu-list'), 'scrollBeginDrag', { nativeEvent: {} });
    await fireEvent(screen.getByTestId('menu-list'), 'layout', layout);
    expect(spy).toHaveBeenCalledTimes(1);
  } finally { spy.mockRestore(); }
});
