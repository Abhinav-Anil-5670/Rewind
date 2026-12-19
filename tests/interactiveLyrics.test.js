import { jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { loadLyrics } from '../src/lyrics/service';
import { activeLine, cuePosition, parseLrc } from '../src/lyrics/timing';
import { finishes } from '../src/theme/finishes';
import Lyrics from '../src/screens/Lyrics';

jest.mock('../src/lyrics/service', () => ({ loadLyrics: jest.fn() }));
const cues = parseLrc('[00:01]One\n[00:02]\n[00:05]Two\n[00:05]More\n[00:09]Three', 10);
const ready = { status: 'ready', source: 'embedded', cues, advance: 0 };
const press = text => fireEvent.press(screen.getByText(text));
function setup() {
  const state = { current: 'a', playing: false };
  const clock = { position: 1, duration: 10 };
  const engine = { subscribeClock: () => () => {}, getClock: () => clock, getState: () => state,
    seek: jest.fn(), play: jest.fn() };
  const ref = createRef();
  const props = { track: { id: 'a' }, engine, db: { advanceLyrics: jest.fn(async () => {}) },
    finish: finishes.Silver, reduced: true, actionRef: ref };
  const wheel = (key, steps) => act(async () => { ref.current[key](steps); });
  return { props, engine, state, wheel };
}

test.each(['lrclib', 'embedded'])('%s success never advertises retry, including during a failed refresh', async source => {
  loadLyrics.mockResolvedValueOnce({ ...ready, source }).mockRejectedValueOnce(new Error('offline'));
  const { props } = setup();
  const view = await render(<Lyrics {...props} />);
  expect(screen.queryByText('Retry')).toBeNull();
  await view.rerender(<Lyrics {...props} track={{ ...props.track }} />);
  expect(screen.getByText('One')).toBeSelected();
  expect(screen.queryByText('Retry')).toBeNull();
});

test('wheel browsing skips blanks, cancels and confirms without autoplay, preserves timing', async () => {
  loadLyrics.mockResolvedValueOnce(ready);
  const { props, wheel, engine } = setup();
  await render(<Lyrics {...props} />);
  await wheel('select');
  await wheel('turn', 2);
  await wheel('select');
  expect(props.db.advanceLyrics).toHaveBeenCalledWith('a', 200, 'embedded');
  await wheel('browse');
  await wheel('turn', 1);
  expect(screen.getByText('One')).toBeSelected();
  await wheel('cancel');
  expect(engine.seek).not.toHaveBeenCalled();
  await wheel('browse');
  await wheel('turn', 1);
  await wheel('select');
  expect(engine.seek).toHaveBeenCalledWith(4.8);
  expect(engine.play).not.toHaveBeenCalled();
  expect(screen.queryByText('Seek here')).toBeNull();
});

test('touch seeks in both directions but drag, momentum and a changed track cannot seek', async () => {
  loadLyrics.mockResolvedValueOnce(ready);
  const { props, state, engine } = setup();
  await render(<Lyrics {...props} />);
  const list = screen.getByTestId('lyric-lines');
  await fireEvent(list, 'scrollBeginDrag', { nativeEvent: {} });
  await fireEvent(list, 'momentumScrollBegin', { nativeEvent: {} });
  await press('Three');
  expect(engine.seek).not.toHaveBeenCalled();
  await fireEvent(list, 'momentumScrollEnd', { nativeEvent: {} });
  await press('Live');
  await fireEvent(list, 'touchStart', { nativeEvent: {} });
  await press('Three');
  await press('One');
  state.current = 'b';
  await press('Three');
  expect(engine.seek.mock.calls).toEqual([[9], [1]]);
});

test('stale result cannot replace unavailable, center retries, instrumental is terminal', async () => {
  let settle;
  loadLyrics.mockImplementationOnce(() => new Promise(resolve => { settle = resolve; }))
    .mockResolvedValueOnce({ status: 'offline' }).mockResolvedValueOnce({ status: 'instrumental' });
  const { props, wheel } = setup();
  const view = await render(<Lyrics {...props} />);
  expect(screen.getByText('Loading lyrics...')).toBeOnTheScreen();
  await view.rerender(<Lyrics {...props} track={{ id: 'b' }} />);
  await act(async () => settle(ready));
  expect(screen.getByText("Couldn't get lyrics")).toBeOnTheScreen();
  expect(screen.getByText('Retry')).toBeOnTheScreen();
  await wheel('select');
  expect(screen.getByText('This track is instrumental')).toBeOnTheScreen();
  expect(screen.queryByText('Retry')).toBeNull();
});

test('offset inversion and bounds respect combined timestamps, blanks and track limits', () => {
  for (const ms of [-350, 350]) {
    expect(activeLine(cues, cuePosition(cues[2], ms, 10), ms)).toBe(2);
  }
  expect(cuePosition(cues[0], 2000, 10)).toBe(0);
  expect(cuePosition(cues[3], -2000, 10)).toBeCloseTo(9.999);
  expect(cuePosition(cues[1], 0, 10)).toBeNull();
  expect(cuePosition(null, 0, 10)).toBeNull();
});

test.each([0, 100, -100, 250, -500])('centered timing label and instructions at %i ms', async advance => {
  loadLyrics.mockResolvedValueOnce({ ...ready, advance });
  const { props, wheel } = setup();
  await render(<Lyrics {...props} />);
  const title = 'Timings ' + (advance > 0 ? '+' : '') + advance + 'ms';
  expect(screen.getByText('Hold center to browse')).toBeOnTheScreen();
  await press(title);
  expect(screen.getByText('Turn to adjust · Center to finish')).toBeOnTheScreen();
  await wheel('select');
  await wheel('browse');
  expect(screen.getByText('Center to seek · MENU to cancel')).toBeOnTheScreen();
  await wheel('cancel');
  expect(screen.getByText(title)).toBeOnTheScreen();
});
