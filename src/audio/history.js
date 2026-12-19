// Session IDs are local idempotency keys. No identifying data leaves the library.
let serial = 0;
export function qualification(duration) {
  return Number.isFinite(duration) && duration > 0 ? Math.min(30, duration / 2) : 30;
}

export class PlayHistory {
  constructor(db, changed, failed) {
    this.db = db;
    this.changed = changed;
    this.failed = failed;
  }

  begin(id, saved) {
    if (!id) {
      this.session = null;
      return;
    }
    if (saved?.id === id && typeof saved.token === 'string' && saved.token &&
        Number.isFinite(saved.seconds) && saved.seconds >= 0) {
      this.session = { id, token: saved.token, seconds: saved.seconds, counted: saved.counted === true };
    } else {
      this.session = { id, token: Date.now().toString(36) + '-' + (++serial) + '-' + Math.random().toString(36).slice(2),
        seconds: 0, counted: false };
    }
  }

  // Only the listening meter supplies credit, never a raw seek position.
  credit(id, seconds, duration) {
    const session = this.session;
    if (session?.id !== id || session.counted || !(seconds > 0) || !this.db.recordPlay) return;
    session.seconds += seconds;
    if (session.seconds < qualification(duration)) return;
    session.counted = true;
    this.db.recordPlay(id, session.token, Date.now()).then(this.changed).catch(() => {
      if (!session.cleared) session.counted = false;
      this.failed();
    });
  }

  async clear(scope) {
    const session = this.session;
    // Block the current session synchronously before enqueueing the clear.
    // Already-enqueued writes run first on the repository's single connection.
    const suppress = session && (session.seconds > 0 || session.counted);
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
