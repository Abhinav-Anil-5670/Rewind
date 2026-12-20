export const albums = [
  { title: 'Dune Telegraph', artist: 'Nila Kite', artwork: 'dune-telegraph.png' },
  { title: 'Paper Tides', artist: 'June Meridian', artwork: 'paper-tides.png' },
  { title: 'Night Bearings', artist: 'Lumen Fold', artwork: 'night-bearings.png' },
];

function track(id, title, album, genre, duration) {
  const record = albums[album];
  return {
    id, title, album, genre, duration, artist: record.artist, albumTitle: record.title,
    artwork: new URL(record.artwork, import.meta.url).href,
    src: new URL('audio/' + id + '.mp3', import.meta.url).href,
    lyrics: null, source: 'Original offline synthesis in compose.py',
    rights: 'No separate audio license assigned. See docs/assets/demo/README.md.',
  };
}

// Durations are decoded seconds. Once loaded, the media element supplies the exact clock.
export const songs = [
  track('sunset-courier', 'Sunset Courier', 0, 'Synthwave', 39.323),
  track('copper-miles', 'Copper Miles', 0, 'Lo-fi', 38.400),
  track('inland-ferry', 'Inland Ferry', 1, 'Acoustic', 38.145),
  track('window-seat', 'Window Seat', 1, 'Jazz', 35.503),
  track('orbit-in-ink', 'Orbit in Ink', 2, 'Ambient', 37.694),
  track('signal-garden', 'Signal Garden', 2, 'Electronic', 36.686),
];

// Standalone interface example. These lines are not a transcript of any track.
export const sample = [
  'A red stamp on the horizon', 'A letter made of light',
  'I read it on the last bus', 'And fold it into night',
];
