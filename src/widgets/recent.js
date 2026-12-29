const digest = /^[a-f0-9]{64}$/;
const image = /^[a-f0-9]{64}\.(jpg|png|webp)$/;

function ranking(rows, catalog) {
  return [...new Set(rows.map(row => row.trackId))].filter(id => {
    const track = catalog.byId.get(id);
    return digest.test(id) && track && !track.unavailable;
  });
}

export function recentCards(rows, catalog) {
  return ranking(rows, catalog).slice(0, 4).map(trackId => {
    const song = catalog.byId.get(trackId);
    return { trackId, title: song.title?.trim().slice(0, 200) || 'Unknown Title',
      artist: song.artist?.trim().slice(0, 200) || 'Unknown Artist',
      artwork: song.cover && image.test(song.artwork) ? song.artwork : null };
  });
}

export function recentPublisher(engine, native) {
  let previous, revision, serial = 0;
  return async () => {
    const catalog = engine.catalog;
    const next = engine.getState().historyRevision;
    if (!native.publishRecent || (previous === catalog && next === revision)) return;
    previous = catalog;
    revision = next;
    const ticket = ++serial;
    try {
      const rows = await engine.db.history(true);
      if (ticket === serial && !engine.closed && engine.catalog === catalog) {
        native.publishRecent(JSON.stringify(recentCards(rows, catalog)));
      }
    } catch {
      if (ticket === serial) previous = null;
    }
  };
}

// Only the live ranking can authorize playback. The launcher never supplies an index.
export async function selectRecent(engine, id, valid) {
  const revision = engine.getState().historyRevision;
  const rows = await engine.db.history(true);
  if (engine.closed || engine.getState().historyRevision !== revision || !valid()) return false;
  const ids = ranking(rows, engine.catalog);
  if (!ids.slice(0, 4).includes(id)) return false;
  const state = engine.getState();
  if (state.current !== id) engine.select(ids, id, state.shuffled, 'recently played');
  return true;
}
