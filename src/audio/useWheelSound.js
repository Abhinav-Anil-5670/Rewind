import { useCallback, useEffect, useRef } from 'react';
import { requireOptionalNativeModule } from 'expo';
import { createAudioPlayer } from 'expo-audio';
import { Asset } from 'expo-asset';
import { clickTrain, wheelGain } from './clicks';

export function useWheelSound(enabled, volume) {
  const gain = useRef(wheelGain(volume));
  const train = useRef(null);
  useEffect(() => { gain.current = wheelGain(volume); }, [volume]);
  useEffect(() => {
    if (!enabled) return;
    const sample = require('../../assets/wheel-click.wav');
    const pool = requireOptionalNativeModule?.('RewindClick');
    let disposed = false;
    let player;
    let seeking = false;
    function fallback() {
      if (disposed) return;
      // Expo Go and iOS use one preloaded effect without media registration.
      try {
        player = createAudioPlayer(sample, { keepAudioSessionActive: false });
        train.current = clickTrain(() => {
          if (!player.isLoaded || seeking) return;
          seeking = true;
          player.seekTo(0).then(() => {
            if (!disposed) {
              player.volume = gain.current;
              player.play();
            }
          }).catch(() => {}).finally(() => { seeking = false; });
        });
      } catch { /* Optional audio feedback must never block navigation. */ }
    }
    if (pool) {
      Asset.fromModule(sample).downloadAsync().then(asset => {
        if (disposed) return;
        pool.prepare(asset.localUri);
        train.current = clickTrain(() => pool.tick(gain.current));
      }).catch(fallback);
    } else fallback();
    return () => {
      disposed = true;
      train.current?.close();
      train.current = null;
      pool?.dispose();
      player?.remove();
      player?.release();
    };
  }, [enabled]);
  return useCallback((count, level = volume) => {
    if (!enabled) return;
    gain.current = wheelGain(level);
    train.current?.step(count);
  }, [enabled, volume]);
}
