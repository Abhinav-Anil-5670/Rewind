function clean(value) {
  return (value ?? '').trim().replace(/\s+/g, ' ').normalize('NFC');
}
const key = value => clean(value).toLowerCase();
export const byTitle = (a, b) => key(a.title).localeCompare(key(b.title)) || a.id.localeCompare(b.id);
const albumName = track => clean(track.album) || 'Unknown Album';
const credit = track => clean(track.albumArtist) || clean(track.artist) || 'Unknown Artist';

export function albumKey(track) {
  return JSON.stringify([key(credit(track)), key(albumName(track))]);
}

export function buildCatalog(tracks) {
  const byId = new Map();
  const groups = new Map();
  const available = [];
  for (const track of tracks) {
    byId.set(track.id, track);
    if (track.unavailable) continue;
    available.push(track);
    const id = albumKey(track);
    if (!groups.has(id)) groups.set(id, {
      id, artist: credit(track), title: albumName(track), tracks: [], cover: null,
    });
    const album = groups.get(id);
    album.tracks.push(track);
    if (!album.cover && track.cover) album.cover = track.cover;
  }
  const albums = [...groups.values()].sort(byTitle);
  for (const album of albums) {
    album.tracks.sort((a, b) => (a.discNumber || 1) - (b.discNumber || 1) ||
      (a.trackNumber || Infinity) - (b.trackNumber || Infinity) || byTitle(a, b));
  }
  return { tracks, available, albums, byId, songs: [...available].sort(byTitle) };
}
