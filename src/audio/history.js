// Session IDs are local idempotency keys. No identifying data leaves the library.
let serial = 0;
export function qualification(duration) {
  return Number.isFinite(duration) && duration > 0 ? duration / 2 : Infinity;
}

export class PlayHistory {
  constructor(db, changed, failed) {
    this.db = db;
    this.changed = changed;
    this.failed = failed;
    this.lastStart = 0;
  }

  begin(id, saved) {
    if (!id) {
      this.session = null;
      return;
    }
    if (saved?.id === id && typeof saved.token === 'string' && saved.token &&
        Number.isFinite(saved.seconds) && saved.seconds >= 0) {
      // Older v8 checkpoints wrote both rankings together when counted.
      this.session = { id, token: saved.token, seconds: saved.seconds, counted: saved.counted === true,
        started: saved.started === true || saved.counted === true };
    } else {
      this.session = { id, token: Date.now().toString(36) + '-' + (++serial) + '-' + Math.random().toString(36).slice(2),
        seconds: 0, counted: false, started: false };
    }
  }

  // Called only for usable native samples. Play requests, preloads, and
  // buffering intent cannot create recency. The meter supplies movement.
  observe(id, playing, seconds, duration) {
    const session = this.session;
    if (session?.id !== id) return;
    if (!session.started) {
      if (!playing) return;
      session.started = true;
      this.lastStart = Math.max(Date.now(), this.lastStart + 1);
      this.db.recordStart(id, session.token, this.lastStart).then(this.changed).catch(() => {
        if (!session.cleared) session.started = false;
        this.failed();
      });
    }
    if (session.counted) return;
    if (Number.isFinite(seconds) && seconds > 0) session.seconds += seconds;
    // Fractional native timestamps can sum to 9.999999999999998 at 10s.
    if (session.seconds + 1e-9 < qualification(duration)) return;
    session.counted = true;
    this.db.recordPlay(id, session.token, Date.now()).then(this.changed).catch(() => {
      if (!session.cleared) session.counted = false;
      this.failed();
    });
  }

  async clear(scope) {
    const session = this.session;
    // The serialized repository commits earlier writes before the clear.
    // Clearing recency alone leaves an in-progress qualification intact.
    const suppress = session?.started && scope !== 'recent';
    const wasCounted = session?.counted;
    if (suppress) session.counted = session.cleared = true;
    try {
      await this.db.clearHistory(scope);
      this.changed();
    } catch (error) {
      if (suppress) {
        session.counted = wasCounted;
        session.cleared = false;
      }
      throw error;
    }
  }
}
