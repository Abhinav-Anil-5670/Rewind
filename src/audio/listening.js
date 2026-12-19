// Native timestamps measure media progress. JS delivery can be late and
// then bursty. Carry a bounded timing difference across consecutive samples
// instead of throwing out every fast callback after a delayed one.
function movement(previous, current) {
  if (!previous?.playing || previous.id !== current.id) return 0;
  const elapsed = (current.at - previous.at) / 1000;
  const advance = current.position - previous.position;
  if (!Number.isFinite(advance) || advance <= 0 || elapsed < 0) return 0;
  const balance = (previous.balance ?? 0) + elapsed - advance;
  if (balance < -0.15) return 0; // A discontinuity, e.g. a remote seek.
  current.balance = Math.min(1, balance);
  // Bound cumulative credit by both the clock and the advancing playhead.
  return Math.max(0, advance + Math.min(balance, 0) - Math.min(previous.balance ?? 0, 0));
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
    if (playing && this.last?.playing && this.last.id === id && this.last.position === position) return 0;
    const seconds = movement(this.last, current);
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
