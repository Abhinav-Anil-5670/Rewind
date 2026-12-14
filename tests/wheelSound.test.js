import { wheelGain } from '../src/audio/clicks';
import { jest } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';
import { requireOptionalNativeModule } from 'expo';
import { Asset } from 'expo-asset';
import { createAudioPlayer } from 'expo-audio';
import { useWheelSound } from '../src/audio/useWheelSound';

jest.mock('expo', () => ({ requireOptionalNativeModule: jest.fn() }));
jest.mock('expo-asset', () => ({ Asset: { fromModule: jest.fn() } }));
jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn() }));

test('one prepared native effect handles bursts and disabling cancels pending ticks', async () => {
  const pool = { prepare: jest.fn(), tick: jest.fn(), dispose: jest.fn() };
  requireOptionalNativeModule.mockReturnValue(pool);
  Asset.fromModule.mockReturnValue({ downloadAsync: async () => ({ localUri: 'file:///click.wav' }) });
  jest.useFakeTimers();
  try {
    const { result, rerender, unmount } = await renderHook(enabled => useWheelSound(enabled), { initialProps: true });
    result.current(2);
    await jest.advanceTimersByTimeAsync(36);
    expect(pool.prepare).toHaveBeenCalledTimes(1);
    expect(pool.tick).toHaveBeenCalledTimes(2);
    expect(pool.tick).toHaveBeenCalledWith(0.28);
    result.current(5, 0);
    expect(pool.tick.mock.lastCall[0]).toBeCloseTo(0.028);
    await rerender(false);
    result.current(1);
    await jest.runAllTimersAsync();
    expect(pool.tick).toHaveBeenCalledTimes(3);
    expect(pool.dispose).toHaveBeenCalledTimes(1);
    expect(createAudioPlayer).not.toHaveBeenCalled();
    await unmount();
  } finally { jest.useRealTimers(); }
});

test('equal slider distances give equal dB changes with the original maximum', () => {
  expect(wheelGain()).toBe(0.28);
  expect(wheelGain(120)).toBe(0.28);
  expect(wheelGain(-2)).toBeCloseTo(0.028);
  expect(wheelGain(50) / wheelGain(0)).toBeCloseTo(wheelGain(100) / wheelGain(50));
});
