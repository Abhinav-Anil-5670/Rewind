import { gamePreferences } from './preferences';
import { requireOptionalNativeModule } from 'expo';
import * as Haptics from 'expo-haptics';

const sounds = requireOptionalNativeModule?.('RewindClick');
export const gameAudioAvailable = !!sounds?.prepareGame && !!sounds?.gameEffect;

export function prepareFeedback(settings) {
  const { gameSounds, gameVolume, gameHaptics } = gamePreferences(settings);
  // Never fall back to an audio player or change the music session.
  if (gameSounds && gameVolume) sounds?.prepareGame?.().catch(() => {});
  return event => {
    if (gameHaptics) {
      const style = event === 'food' ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium;
      Haptics.impactAsync(style).catch(() => {});
    }
    if (gameSounds && gameVolume) {
      try { sounds?.gameEffect?.(event, (gameVolume / 100) ** 2); }
      catch { /* Optional native effects must never break play. */ }
    }
  };
}
