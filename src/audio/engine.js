import { isRunningInExpoGo } from 'expo';
import { createAudioPlaylist, setAudioModeAsync } from 'expo-audio';
import { Platform } from 'react-native';
import { SleepTimer } from './sleep';
import { PlayHistory } from './history';
import { Listening } from './listening';
import { available } from '../library/files';
import { changeQueue, clamp, repeats, restoreQueue, shuffleOrder, skipIndex } from './queue';

// A queue revision owns one native playlist. React reads transport changes separately
// from the high-frequency clock so a playing song never redraws a browsing menu.
export class Playback {
  listening = new Listening();
  sleep = new SleepTimer(this);
  listeners = new Set();
  clocks = new Set();
  clock = { position: 0, duration: 0 };
  lastSaved = 0;
  native = null;
  missing = new Set();
  foreground = true;
  getState = () => this.state;
  getClock = () => this.clock;
  subscribe = listener => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  subscribeClock = listener => {
    this.clocks.add(listener);
    return () => this.clocks.delete(listener);
  };

  constructor(db, catalog, saved, notify) {
    this.db = db;
    this.setCatalog(catalog);
    this.notify = notify;
    const { position, ...queue } = restoreQueue(saved, catalog.byId);
    this.state = { ...queue, playing: false, loading: false, ended: false, error: null };
    this.clock = { position, duration: 0 };
    this.history = new PlayHistory(db, () => {
      if (this.closed) return;
      this.update({ historyRevision: (this.state.historyRevision || 0) + 1 });
      this.save();
    }, () => this.notify('Could not save listening history. Check free space.'));
    this.history.begin(queue.current, saved?.session);
  }

  setCatalog(catalog) {
    const old = this.catalog;
    this.catalog = catalog;
    this.listening.sync(catalog.tracks);
    // A changed path or availability may invalidate native playlist indexes.
    // Metadata-only changes must never restart audio.
    if (this.state?.current && this.state.order.every(id => catalog.byId.has(id)) &&
        this.state.order.some(id => {
          const before = old.byId.get(id);
          const after = catalog.byId.get(id);
          return before?.uri !== after.uri || !!before?.unavailable !== !!after.unavailable;
        })) {
      this.load(this.state, this.wantsPlayback(), this.state.ended ? 0 : this.clock.position);
    } else if (this.mediaKey) this.lockScreen();
  }

  async start() {
    try {
      await setAudioModeAsync({
        playsInSilentMode: true, allowsRecording: false,
        shouldPlayInBackground: !isRunningInExpoGo(), interruptionMode: 'doNotMix',
      });
    } catch {
      this.notify('Background audio is unavailable in this client.');
    }
    if (!this.closed && this.state.current) this.load(this.state, false, this.clock.position);
  }

  update(patch) {
    if (Object.keys(patch).every(key => this.state[key] === patch[key])) return;
    if ('current' in patch && patch.current !== this.state.current && patch.current !== this.history.session?.id) {
      this.history.begin(patch.current);
    }
    this.state = { ...this.state, ...patch };
    this.listeners.forEach(listener => listener());
  }

  setClock(position, duration) {
    if (this.clock.position === position && this.clock.duration === duration) return;
    this.clock = { position, duration };
    this.clocks.forEach(listener => listener());
  }

  checkpointSoon() {
    // Bound queue serialization during fast wheel sweeps. Lifecycle events
    // and transport changes still force an immediate checkpoint.
    if (!this.checkpoint) this.checkpoint = setTimeout(this.save, 200);
  }

  save = () => {
    clearTimeout(this.checkpoint);
    this.checkpoint = null;
    if (this.closed) return;
    this.lastSaved = Date.now();
    const { original, order, current, shuffled, repeat, repeatAutomatic, volume } = this.state;
    const failed = () => {
      if (!this.saveError) this.notify('Could not save playback or listening time. Check free space.');
      this.saveError = true;
    };
    this.listening.flush(this.db, failed);
    this.db.save('playback', { original, order, current, shuffled, repeat, repeatAutomatic, volume,
      session: this.state.ended ? null : this.history.session && { ...this.history.session },
      position: this.state.ended ? 0 : this.clock.position })
      .catch(failed);
  };

  detach() {
    this.listening.last = null;
    clearTimeout(this.timeout);
    clearTimeout(this.seekTimeout);
    clearTimeout(this.startTimeout);
    this.starting = false;
    const previous = this.native;
    this.native = null;
    clearInterval(this.monitor);
    this.monitor = null;
    try { this.listener?.remove(); } catch { /* Already released. */ }
    this.listener = null;
    this.pending = null;
    this.seeking = null;
    const ownedControls = !!this.mediaKey;
    this.mediaKey = null;
    this.mediaFailed = false;
    if (previous) {
      // A native error in one teardown step must not strand the media session.
      for (const method of ['pause', 'clearLockScreenControls', 'destroy', 'release']) {
        if (method === 'clearLockScreenControls' && !ownedControls) continue;
        try { previous[method](); } catch { /* Already unavailable. */ }
      }
    }
  }

  close() {
    this.save();
    this.sleep.clear(false);
    this.closed = true;
    this.detach();
    this.listeners.clear();
    this.clocks.clear();
  }

  fail(message) {
    if (this.sleep.value?.track) this.sleep.clear(false);
    this.detach();
    this.sleep.bind();
    this.update({ playing: false, loading: false, error: message });
    this.save();
  }

  lockScreen() {
    if (!this.native || this.mediaFailed || isRunningInExpoGo()) return;
    const track = this.catalog.byId.get(this.state.current);
    if (!track) return;
    const metadata = { title: track.title, artist: track.artist, albumTitle: track.album };
    if (track.cover?.uri) metadata.artworkUrl = track.cover.uri;
    // An unrelated scan or edit must not reinstall remote commands.
    const key = JSON.stringify([track.id, metadata]);
    if (key === this.mediaKey) return;
    try {
      if (this.mediaKey) this.native.updateLockScreenMetadata(metadata);
      else {
        // SDK 58 defaults both track commands to disabled. Keep scrubbing
        // available for every queue and use interval buttons for a lone song.
        const multi = this.nativeOrder.length > 1;
        this.native.setActiveForLockScreen(true, metadata, {
          showNextTrack: multi, showPreviousTrack: multi, isLiveStream: false,
          showSeekForward: !multi, showSeekBackward: !multi,
          seekForwardIntervalSeconds: 5, seekBackwardIntervalSeconds: 5,
        });
      }
      this.mediaKey = key;
      this.monitorRemoteChanges();
    } catch {
      this.mediaFailed = true;
      this.notify('Lock-screen controls are unavailable in this client.');
    }
  }

  monitorRemoteChanges() {
    // SDK 58 AVQueuePlayer periodic time events can stop on a remote pause.
    // Read the actual player while visible, never extrapolate a playhead.
    if (Platform.OS !== 'ios' || !this.mediaKey || !this.foreground || this.monitor) return;
    this.monitor = setInterval(() => this.refreshStatus(), 1000);
  }

  setForeground(active) {
    if (this.closed) return;
    this.foreground = active;
    if (active) {
      this.sleep.check();
      this.refreshStatus();
      this.monitorRemoteChanges();
    } else {
      clearInterval(this.monitor);
      this.monitor = null;
      this.save();
    }
  }

  load(queue, play, position = 0) {
    if (this.closed) return;
    if (!queue.current || (this.sleep.value?.track && this.sleep.value.track !== queue.current)) this.sleep.clear(false);
    if (this.state.ended && play && queue.current === this.state.current) this.history.begin(queue.current);
    this.sleep.unbind();
    const hadControls = !!this.mediaKey;
    this.detach();
    this.update({ ...queue, sleep: this.sleep.value, playing: false, loading: !!queue.current, ended: false, error: null });
    this.setClock(position, 0);
    this.save();
    if (!queue.current) return;
    try {
      const { byId } = this.catalog;
      if (!available(byId.get(queue.current))) {
        this.missing.add(queue.current);
        this.fail('File missing. Rescan the library, import again or skip.');
        return;
      }
      // Recheck only previously failed paths on rebuild, including shuffle.
      // A transient provider failure never removes a saved queue entry.
      for (const id of this.missing) {
        const track = byId.get(id);
        if (!track || track.unavailable || id === queue.current || available(track)) this.missing.delete(id);
      }
      this.nativeOrder = this.sleep.isolated ? [queue.current] : queue.order.filter(id =>
        byId.has(id) && !byId.get(id).unavailable && !this.missing.has(id));
      const index = this.nativeOrder.indexOf(queue.current);
      if (index < 0) throw new Error('Invalid queue selection');
      const list = createAudioPlaylist({
        sources: this.nativeOrder.map(id => ({ uri: byId.get(id).uri })),
        updateInterval: 300, loop: this.sleep.value?.track ? 'none' : queue.repeat,
      });
      this.native = list;
      if (list.trackCount !== this.nativeOrder.length) throw new Error('Native queue mismatch');
      list.volume = queue.volume;
      if (index > 0) list.skipTo(index);
      this.pending = { index, position, play };
      this.listener = list.addListener('playlistStatusUpdate', status => {
        if (this.native === list) this.status(status);
      });
      this.sleep.bind();
      if (this.native !== list) return;
      if (hadControls && !play) this.lockScreen();
      this.watchLoad();
      this.status(list.currentStatus);
    } catch {
      this.fail('Cannot open this audio file. Try another song.');
    }
  }

  refreshStatus() {
    try {
      if (this.native) this.status(this.native.currentStatus);
    } catch { /* The next native event will update the clock. */ }
  }

  watchLoad() {
    clearTimeout(this.timeout);
    const deadline = setTimeout(() => {
      // JS may wake after the deadline even though native playback advanced.
      this.refreshStatus();
      if (this.timeout === deadline && this.state.loading) this.fail('Unable to decode this track. Try another song.');
    }, 12000);
    this.timeout = deadline;
  }

  status(status) {
    const list = this.native;
    if (!list || !status) return;
    const { currentIndex, isLoaded, isBuffering, playing, didJustFinish } = status;
    const current = this.nativeOrder[currentIndex];
    if (!current || this.pending?.issuing) return;
    // A transition may overtake queued buffering, seek or finish events.
    const changed = current !== this.state.current;
    if (list.currentIndex !== currentIndex) return;
    // A confirmed remote skip supersedes a pending restore or wheel skip.
    if (this.pending && currentIndex !== this.pending.index) this.pending = null;
    if (changed || didJustFinish || playing) {
      this.starting = false;
      clearTimeout(this.startTimeout);
    }
    if (changed || didJustFinish) {
      this.seeking = null;
      clearTimeout(this.seekTimeout);
    }
    if (status.error) {
      if (changed) this.setClock(0, 0);
      this.update({ current });
      return this.fail('Audio decoding failed. Skip or remove this song.');
    }
    const duration = Number.isFinite(status.duration) && status.duration > 0 ? status.duration : 0;
    const position = Number.isFinite(status.currentTime) ? Math.max(0, status.currentTime) : 0;

    if (!isLoaded || isBuffering || this.seeking || this.pending) this.listening.last = null;
    else {
      const last = this.listening.last;
      const now = performance.now();
      // Expo can wrap a one-song queue without changing the native index.
      // App seeks invalidate last. Require continuous travel across the boundary.
      const looping = this.state.repeat === 'single' || (this.state.repeat === 'all' && this.nativeOrder.length === 1);
      const elapsed = last ? (now - last.at) / 1000 : 0;
      const wrap = looping && last?.id === current && last.playing && playing && !didJustFinish &&
        duration > 0 && position < last.position && last.position >= duration * 0.75 &&
        position < duration * 0.25 && Math.abs(duration - last.position + position - elapsed) <= 0.15;
      if (changed || wrap || (this.state.ended && playing)) this.history.begin(current);
      const audible = playing === true && !didJustFinish;
      const seconds = this.listening.sample(current, position, audible, now);
      this.history.observe(current, audible, seconds, duration || this.catalog.byId.get(current)?.duration);
    }

    if (changed) {
      if (this.sleep.value?.track) this.sleep.clear();
      this.update({ current, ended: false });
      this.setClock(0, 0);
      if (this.mediaKey) {
        this.mediaFailed = false;
        this.lockScreen();
      }
      this.watchLoad();
    }
    if (didJustFinish && this.sleep.value?.track === current && !this.pending) {
      this.sleep.expire(true);
      return;
    }
    if (didJustFinish && this.state.repeat === 'none' && currentIndex === this.nativeOrder.length - 1) {
      clearTimeout(this.timeout);
      if (this.state.ended) return;
      this.update({ playing: false, loading: false, ended: true });
      const end = duration || this.clock.duration;
      this.setClock(end, end);
      this.save();
      // AVQueuePlayer consumes its final item and ExoPlayer can remain in
      // STATE_ENDED. Leave a paused, playable target for the next remote Play.
      if (this.mediaKey) {
        try {
          list.pause();
          list.skipTo(currentIndex);
          this.setClock(0, end);
        } catch { /* The in-app Play action can still reload the queue. */ }
      }
      return;
    }
    const scrubbedBack = isLoaded && position > 0 && position < duration - 0.1;
    if (this.state.ended && !playing && !changed && !scrubbedBack) return;
    // AVQueuePlayer may report an empty buffer for a ready, paused item
    // until play() starts filling it, including after a restore seek.
    const waitingForAudio = isBuffering && !this.pending && (this.starting || playing);
    if (!isLoaded || waitingForAudio || (this.pending?.position > 0 && !duration)) {
      if (!this.state.loading) this.watchLoad();
      this.update({ loading: true });
      if (changed) this.save();
      return;
    }
    clearTimeout(this.timeout);
    if (this.pending) {
      const request = this.pending;
      this.pending = null;
      this.setClock(clamp(request.position, duration), duration);
      this.update({ loading: false });
      if (request.position > 0 && duration > 0) {
        this.seek(Math.min(request.position, Math.max(0, duration - 0.1)), request.play);
      } else if (request.play) this.play();
      return;
    }
    if (this.seeking) return;
    const transitioned = this.state.playing !== playing || this.state.loading;
    const pausedSeek = !playing && this.clock.position !== position;
    this.update({ playing, loading: false, ended: false });
    this.setClock(position, duration);
    if (playing && !this.mediaKey && !this.mediaFailed) this.lockScreen();
    if (changed || transitioned || pausedSeek || (playing && Date.now() - this.lastSaved >= 2000)) this.save();
  }

  pauseForSleep(nativePaused, end) {
    if (this.pending) this.pending.play = false;
    if (this.seeking) this.seeking.resume = false;
    const active = this.starting || this.native?.playing || this.state.playing;
    this.starting = false;
    clearTimeout(this.startTimeout);
    if (!this.native) return;
    if (!nativePaused && active) this.native.pause();
    if (end) {
      clearTimeout(this.timeout);
      this.update({ playing: false, ended: true, loading: false });
      this.setClock(this.clock.duration, this.clock.duration);
    } else {
      this.refreshStatus();
      if (!nativePaused && active) this.update({ playing: false });
    }
    this.save();
  }

  play() {
    try {
      this.mediaFailed = false;
      this.lockScreen();
      this.starting = true;
      clearTimeout(this.startTimeout);
      this.startTimeout = setTimeout(() => {
        this.refreshStatus();
        if (this.starting) this.fail('Playback did not start. Press play to retry.');
      }, 12000);
      this.native.play();
    } catch { this.fail('Playback could not start.'); }
  }

  toggle() {
    if (!this.state.current) return;
    if (this.pending) {
      this.pending.play = !this.pending.play;
      return;
    }
    if (!this.native || this.state.ended) return this.load(this.state, true, this.state.ended ? 0 : this.clock.position);
    if (this.seeking?.resume) {
      this.seeking.resume = false;
      return;
    }
    if (this.starting || this.native.playing || this.state.playing) {
      this.starting = false;
      clearTimeout(this.startTimeout);
      this.native.pause();
      this.update({ playing: false });
      this.status(this.native.currentStatus);
      this.save();
    } else this.play();
  }

  async seek(seconds, resume = false) {
    const list = this.native;
    if (!list || !this.clock.duration || !Number.isFinite(seconds)) return;
    // An explicit jump to the end is still a seek, not a completion event.
    const target = clamp(seconds, this.sleep.value?.track ? Math.max(0, this.clock.duration - 0.1) : this.clock.duration);
    if (this.state.ended) return this.load(this.state, resume, target);
    this.listening.last = null;
    this.setClock(target, this.clock.duration);
    this.checkpointSoon();
    // Supersede rapid wheel seeks, committing only the last requested position.
    if (this.seeking) {
      this.seeking.next = target;
      return;
    }
    const seek = { next: target, resume, track: this.state.current };
    this.seeking = seek;
    const active = () => this.native === list && this.seeking === seek;
    // A system skip can precede the corresponding JS event. Never apply
    // a queued wheel seek or delayed resume to the new item.
    const sameTrack = () => {
      if (!active()) return false;
      if (this.nativeOrder[list.currentIndex] === seek.track) return true;
      this.seeking = null;
      clearTimeout(this.seekTimeout);
      this.refreshStatus();
      return false;
    };
    this.seekTimeout = setTimeout(() => {
      if (sameTrack()) this.fail('Seeking timed out. Press play to retry.');
    }, 12000);
    try {
      while (seek.next !== null && sameTrack()) {
        const value = seek.next;
        seek.next = null;
        await list.seekTo(value);
      }
      if (sameTrack()) {
        clearTimeout(this.seekTimeout);
        this.seeking = null;
        if (seek.resume) this.play();
        if (this.native === list) this.status(list.currentStatus);
      }
    } catch {
      if (sameTrack()) this.fail('Unable to seek in this file.');
    }
  }

  syncTransition() {
    // A native auto-advance or remote command can beat its JS status event.
    // Only reconcile a changed item. A same-item snapshot can still be
    // acknowledging an earlier play, pause or seek.
    if (this.native && this.nativeOrder[this.native.currentIndex] !== this.state.current) {
      this.refreshStatus();
    }
  }

  select(ids, current, shuffled = this.state.shuffled, source = 'library') {
    this.syncTransition();
    // Reopening a song is navigation only, even from a different collection.
    if (current != null && current === this.state.current) return;
    if (source === 'queue') return this.load({ ...this.state, current }, true);
    const repeat = this.state.repeatAutomatic
      ? (source === 'playlist' ? 'all' : 'none')
      : this.state.repeat;
    const original = [...new Set(ids)];
    if (!original.length) return;
    const order = shuffled ? shuffleOrder(original, current) : original;
    this.load({ ...this.state, original, order, current: current ?? order[0], shuffled, repeat }, true);
  }

  wantsPlayback() {
    return this.pending?.play ?? (this.starting || this.seeking?.resume || this.state.playing);
  }

  skip(direction) {
    this.syncTransition();
    // A folder file can disappear after the last scan. Probe only the
    // candidates we reach, before tearing down the audible playlist.
    const target = skipIndex(this.state, direction, id => {
      const track = this.catalog.byId.get(id);
      if (!track || track.unavailable) return false;
      if (available(track)) {
        this.missing.delete(id);
        return true;
      }
      this.missing.add(id);
      return false;
    });
    if (target < 0) {
      if (direction < 0) this.seek(0);
      return;
    }
    const play = this.wantsPlayback();
    const current = this.state.order[target];
    const list = this.native;
    // The logical order retains unavailable IDs. Translate by identity,
    // including when a previously missing file has become readable again.
    const index = this.nativeOrder?.indexOf(current) ?? -1;
    // Reuse the native queue for ordinary skips. Replace a playlist with an
    // outstanding asynchronous seek so it cannot affect the next track.
    if (!list || index < 0 || (this.missing.size && this.nativeOrder.some(id => this.missing.has(id))) ||
        this.sleep.value?.track || this.seeking || this.pending || this.state.ended || current === this.state.current) {
      return this.load({ ...this.state, current }, play);
    }
    try {
      this.listening.last = null;
      this.starting = false;
      clearTimeout(this.startTimeout);
      const request = { index, position: 0, play, issuing: true };
      this.pending = request;
      this.update({ current, playing: false, loading: true });
      this.setClock(0, 0);
      this.save();
      list.pause();
      list.skipTo(index);
      request.issuing = false;
      if (this.mediaKey) this.lockScreen();
      this.watchLoad();
      this.status(list.currentStatus);
    } catch {
      this.fail('Could not change tracks. Press play to retry.');
    }
  }

  edit(id, action) {
    const next = changeQueue(this.state, id, action);
    if (next === this.state) return;
    const same = this.state.current === next.current;
    this.load(next, same && this.wantsPlayback(), same && !this.state.ended ? this.clock.position : 0);
  }

  shuffle() {
    const { original, current, shuffled } = this.state;
    const order = shuffled ? original : shuffleOrder(original, current);
    // Keep the current native session when shuffle produces the same order.
    if (order.every((id, i) => id === this.state.order[i])) {
      this.update({ shuffled: !shuffled });
      this.save();
      return;
    }
    this.load({ ...this.state, order, shuffled: !shuffled },
      this.wantsPlayback(), this.state.ended ? 0 : this.clock.position);
  }

  repeat() {
    const next = repeats[(repeats.indexOf(this.state.repeat) + 1) % repeats.length];
    if (this.native && !this.sleep.value?.track) this.native.loop = next;
    this.update({ repeat: next, repeatAutomatic: false });
    this.save();
  }

  volume(value) {
    const volume = clamp(Math.round(value * 100) / 100, 1);
    if (this.native) this.native.volume = volume;
    this.update({ volume });
    this.checkpointSoon();
  }
}
