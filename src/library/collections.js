export const FAVORITES = 1;

export function playlistName(input, lists, editing) {
  const name = input.trim();
  if (!name || name.length > 80) throw new Error('Enter a playlist name of 1 to 80 characters.');
  const reserved = ['Queue', 'Recently Added', 'New Playlist'];
  const names = lists.filter(list => list.id !== editing).map(list => list.name);
  if ([...reserved, ...names].some(value => value.toLowerCase() === name.toLowerCase())) {
    throw new Error('This name is in use. Choose another name.');
  }
  return name;
}

export function metadata(input) {
  const title = input.title.trim();
  if (!title) throw new Error('Enter a song title.');
  const number = String(input.trackNumber ?? '').trim();
  if (number && (!/^\d+$/.test(number) || +number < 1 || +number > 999999)) {
    throw new Error('Use a track number from 1 to 999999 or leave it blank.');
  }
  return {
    title, artist: input.artist.trim() || 'Unknown Artist',
    album: input.album.trim() || 'Unknown Album', genre: input.genre.trim() || 'Unknown Genre',
    trackNumber: number ? Number(number) : null,
  };
}

export function search(songs, query) {
  const needle = query.trim().toLowerCase();
  return needle ? songs.filter(song =>
    [song.title, song.artist, song.album].some(value => value.toLowerCase().includes(needle))) : songs;
}

export function changeMembers(ids, id, action) {
  const index = ids.indexOf(id);
  if (action === 'add' && index === -1) return [...ids, id];
  if (index < 0) return ids;
  if (action === 'remove') return ids.filter(item => item !== id);
  const next = index + (action === 'up' ? -1 : action === 'down' ? 1 : 0);
  if (index === next || next < 0 || next >= ids.length) return ids;
  const result = [...ids];
  result.splice(index, 1);
  result.splice(next, 0, id);
  return result;
}
