import { movementStyle } from './motion';

export function gamePreferences(saved) {
  return {
    movementStyle: movementStyle(saved?.movementStyle),
    gameSounds: saved?.gameSounds !== false,
    gameHaptics: saved?.gameHaptics !== false,
    gameVolume: Number.isInteger(saved?.gameVolume) && saved.gameVolume >= 0 && saved.gameVolume <= 100
      ? saved.gameVolume : 45,
  };
}
