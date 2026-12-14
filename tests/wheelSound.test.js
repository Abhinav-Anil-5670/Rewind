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
    result.current(5);
    await rerender(false);
    await jest.runAllTimersAsync();
    expect(pool.tick).toHaveBeenCalledTimes(3);
    expect(pool.dispose).toHaveBeenCalledTimes(1);
    expect(createAudioPlayer).not.toHaveBeenCalled();
    await unmount();
  } finally { jest.useRealTimers(); }
});
