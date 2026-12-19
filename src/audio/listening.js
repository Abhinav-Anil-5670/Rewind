// Only count forward native playhead movement following a playing sample.
// Wall time bounds credit for external seeks. Explicit app seeks break the pair.
export function playedSeconds(previous, current) {
  if (!previous?.playing || previous.id !== current.id) return 0;
  const elapsed = (current.at - previous.at) / 1000;
  const advance = current.position - previous.position;
  if (advance <= 0 || elapsed <= 0 || advance > elapsed + 0.15) return 0;
  return Math.min(advance, elapsed);
}

export class Listening {
  totals = new Map();
  pending = new Map();

  sync(tracks) {
    const ids = new Set(tracks.map(track => track.id));
    for (const id of this.totals.keys()) {
      if (!ids.has(id)) {
        this.totals.delete(id);
        this.pending.delete(id);
      }
    }
    for (const track of tracks) {
      if (!this.totals.has(track.id)) this.totals.set(track.id, track.listened ?? 0);
    }
  }

  sample(id, position, playing, at = performance.now()) {
    const current = { id, position, playing, at };
    const seconds = playedSeconds(this.last, current);
    this.last = current;
    if (!seconds || !this.totals.has(id)) return 0;
    this.totals.set(id, this.totals.get(id) + seconds);
    this.pending.set(id, (this.pending.get(id) ?? 0) + seconds);
    return seconds;
  }

  flush(db, onError) {
    for (const [id, seconds] of this.pending) {
      this.pending.delete(id);
      db.listen(id, seconds).catch(() => {
        if (this.totals.has(id)) this.pending.set(id, (this.pending.get(id) ?? 0) + seconds);
        onError();
      });
    }
  }
}

export function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remaining = Math.floor(seconds % 60);
  return hours ? hours + 'h ' + minutes + 'm' : minutes + 'm ' + remaining + 's';
}
