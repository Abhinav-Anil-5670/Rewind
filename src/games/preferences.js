export function gamePreferences(saved) {
  return {
    gameSounds: saved?.gameSounds !== false,
    gameHaptics: saved?.gameHaptics !== false,
    gameVolume: Number.isInteger(saved?.gameVolume) && saved.gameVolume >= 0 && saved.gameVolume <= 100
      ? saved.gameVolume : 45,
  };
}
