import { requireOptionalNativeModule } from 'expo';

export const sleepMinutes = [5, 10, 15, 30, 45, 60, 90, 120];

export function sleepLabel(timer, now = Date.now()) {
  if (!timer) return 'Off';
  if (timer.track) return 'End of song';
  const seconds = Math.max(0, Math.ceil((timer.deadline - now) / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

let generation = 0;

// One session-scoped deadline. Rebind it to each new playlist without extending it.
// No cold restore: an old deadline must never pause a new listening session.
export class SleepTimer {
  value = null;
  bridge = requireOptionalNativeModule?.('RewindSleep');

  constructor(player) {
    this.player = player;
  }

  unbind() {
    clearTimeout(this.timeout);
    this.subscription?.remove();
    this.subscription = null;
    if (this.token) this.bridge.cancel(this.token);
    this.token = null;
  }

  bind() {
    this.unbind();
    const { value, player, bridge } = this;
    if (!value) return;
    if (value.deadline) this.schedule(value);
    if (!bridge || !player.native) return;
    const token = ++generation;
    this.token = token;
    try {
      this.subscription = bridge.addListener('expired', event => {
        if (this.token !== event.token || this.value !== value) return;
        if (event.skipped) this.clear();
        else this.expire(true);
      });
      bridge.arm(player.native, value.deadline || 0, token);
    } catch {
      this.unbind();
      this.bridge = null;
      if (value.track) this.isolate();
      else this.schedule(value);
    }
  }

  schedule(value) {
    clearTimeout(this.timeout);
    this.timeout = setTimeout(() => {
      if (this.value !== value) return;
      if (!this.check()) this.schedule(value);
    }, Math.max(0, value.deadline - Date.now()));
  }

  check() {
    if (!this.value?.deadline || Date.now() < this.value.deadline) return false;
    this.expire(false);
    return true;
  }

  clear(restore = true) {
    const { value, player } = this;
    if (!value) return;
    const isolated = this.isolated;
    this.isolated = false;
    this.value = null;
    this.unbind();
    player.update({ sleep: null });
    if (restore && value.track && player.native) {
      if (isolated) player.load(player.state, player.wantsPlayback(), player.clock.position);
      else player.native.loop = player.state.repeat;
    }
  }

  // Expo Go has no native boundary hook. Give its decoder only this song,
  // retaining the complete logical queue and repeat preference in Playback.
  isolate() {
    this.isolated = true;
    const p = this.player;
    p.load(p.state, p.wantsPlayback(), p.clock.position);
  }

  set(option) {
    const p = this.player;
    if (p.closed || (option === 'song' && (!p.native || p.state.ended || p.state.error))) return;
    if (option !== 'song' && option !== 0 && !sleepMinutes.includes(option)) return;
    if (option === 'song' && this.value?.track === p.state.current) return;
    this.clear();
    if (!option) return;
    this.value = option === 'song' ? { track: p.state.current } :
      { minutes: option, deadline: Date.now() + option * 60000 };
    p.update({ sleep: this.value });
    if (this.value.track) {
      if (!this.bridge) return this.isolate();
      p.native.loop = 'none';
    }
    this.bind();
  }

  expire(nativePaused) {
    const p = this.player;
    const track = this.value?.track;
    const isolated = this.isolated;
    this.clear(!isolated);
    if (track && p.state.current !== track) return;
    p.pauseForSleep(nativePaused, !!track);
  }
}
