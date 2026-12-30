import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Haptics from 'expo-haptics';
import { gamePreferences } from './preferences';

const sounds = requireOptionalNativeModule?.('RewindClick');
export const gameAudioAvailable = !!sounds?.prepareGame && !!sounds?.gameEffect;

function optional(send) {
  try { send()?.catch?.(() => {}); }
  catch { /* A missing or shutting-down native module cannot stop a round. */ }
}

function pulse(apple) {
  if (Platform.OS === 'android') {
    return Haptics.performAndroidHapticsAsync(apple ? Haptics.AndroidHaptics.Keyboard_Tap : Haptics.AndroidHaptics.Context_Click);
  }
  return Haptics.impactAsync(apple ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
}

export function prepareFeedback(settings, bank = sounds, vibrate = pulse) {
  const { gameSounds, gameVolume, gameHaptics } = gamePreferences(settings);
  const gain = gameSounds ? (gameVolume / 100) ** 1.5 : 0;
  if (gain) optional(() => bank?.prepareGame?.());
  return event => {
    const apple = event.startsWith('food');
    if (gameHaptics && (apple || event === 'over')) optional(() => vibrate(apple));
    if (gain) optional(() => bank?.gameEffect?.(event, gain));
  };
}
