import { songs } from '../assets/demo/library.js';

export const themes = ['Silver', 'Midnight', 'Retro'];
export const repeats = ['Off', 'All', 'One'];
const defaults = { theme: 'Silver', volume: 65, clicks: true, shuffle: false, repeat: 'Off' };
const storageKey = 'rewind.demo.v1';

function preferences() {
  const prefs = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (themes.includes(saved?.theme)) prefs.theme = saved.theme;
    if (repeats.includes(saved?.repeat)) prefs.repeat = saved.repeat;
    if (Number.isInteger(saved?.volume) && saved.volume >= 0 && saved.volume <= 100) prefs.volume = saved.volume;
    for (const key of ['clicks', 'shuffle']) {
      if (typeof saved?.[key] === 'boolean') prefs[key] = saved[key];
    }
  } catch {
    // The demo also works with storage blocked.
  }
  return prefs;
}

export function createPlayback(audio, notify) {
  const prefs = preferences();
  const session = navigator.mediaSession;
  let list = songs;
  let track = songs[0];
  let queue, request = 0, timeout, loading = false, error = '';
  let pendingSeek = 0;
  let volumeSupported = true;

  function save(changes) {
    Object.assign(prefs, changes);
    try {
      localStorage.setItem(storageKey, JSON.stringify(prefs));
    } catch {
      // Keep preferences for this visit.
    }
  }

  function volume(value) {
    const level = Math.max(0, Math.min(100, Math.round(value)));
    try {
      audio.volume = level / 100;
      volumeSupported = Math.abs(audio.volume - level / 100) < .001;
    } catch {
      volumeSupported = false;
    }
    if (volumeSupported && prefs.volume !== level) save({ volume: level });
  }

  function order() {
    queue = [...list];
    if (!prefs.shuffle) return;
    queue.splice(queue.indexOf(track), 1);
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    queue.unshift(track);
  }

  const hasSource = () => audio.getAttribute('src') === track.src;
  const ready = () => hasSource() && audio.readyState >= 1 && Number.isFinite(audio.duration);
  const duration = () => ready() ? audio.duration : track.duration;
  const position = () => ready() ? audio.currentTime : pendingSeek;
  const active = () => hasSource() && !audio.paused && !audio.ended && !error;

  function status() {
    if (error) return 'Unavailable';
    if (audio.ended && hasSource()) return 'Ended';
    if (loading) return 'Loading…';
    if (!active()) return 'Paused';
    if (audio.seeking) return 'Seeking…';
    return audio.readyState >= 3 ? 'Playing' : 'Buffering…';
  }

  function mediaInfo() {
    if (!session || !window.MediaMetadata) return;
    try {
      session.metadata = new window.MediaMetadata({
        title: track.title, artist: track.artist, album: track.albumTitle,
        artwork: [{ src: track.artwork, sizes: '512x512', type: 'image/png' }],
      });
    } catch { /* Artwork and metadata are optional. */ }
  }

  function update(type = 'state') {
    if (session) {
      try {
        if (hasSource() || session.metadata) session.playbackState = status() === 'Playing' ? 'playing' : 'paused';
        if (!hasSource()) session.setPositionState?.();
        else if (ready() && !audio.seeking) {
          session.setPositionState?.({ duration: duration(), position: Math.min(position(), duration()),
            playbackRate: audio.playbackRate });
        }
      } catch { /* Some browsers only expose a subset of Media Session. */ }
    }
    notify(type);
  }

  function stopWaiting() {
    clearTimeout(timeout);
    loading = false;
  }

  function fail(message) {
    request++;
    stopWaiting();
    error = message;
    audio.pause();
    update();
  }

  function waitForAudio() {
    if (loading) return;
    loading = true;
    timeout = setTimeout(() => fail('Load timed out'), 20000);
  }

  function play() {
    if (active() && !loading) return;
    const token = ++request;
    const reload = !hasSource() || audio.error || error;
    stopWaiting();
    error = '';
    if (reload) {
      audio.src = track.src;
      mediaInfo();
    } else if (audio.ended) {
      audio.currentTime = 0;
    }
    waitForAudio();
    // Call play synchronously inside the gesture. A later command supersedes this promise.
    audio.play().then(() => {
      if (token !== request) return;
      stopWaiting();
      update();
    }).catch(reason => {
      if (token !== request || error) return;
      fail(reason.name === 'NotAllowedError' ? 'Playback blocked' : 'Can’t play audio');
    });
    update();
  }

  function pause() {
    request++;
    stopWaiting();
    audio.pause();
    update();
  }

  function seek(seconds) {
    if (!Number.isFinite(seconds)) return;
    const target = Math.max(0, Math.min(duration(), seconds));
    // Some engines emit ended even for a paused seek to the last sample.
    const point = active() ? target : Math.min(target, Math.max(0, duration() - .01));
    if (ready()) audio.currentTime = point;
    else pendingSeek = point;
    update('position');
  }

  function change(next, start) {
    request++;
    stopWaiting();
    error = '';
    pendingSeek = 0;
    audio.pause();
    track = next;
    if (start) play();
    else {
      // A paused skip changes the selection without fetching another file.
      audio.removeAttribute('src');
      audio.load();
      if (session?.metadata) mediaInfo();
    }
    update('track');
  }

  function select(next, from) {
    const same = next === track;
    if (list !== from || !same) {
      list = from;
      track = next;
      order();
    }
    if (!same) change(next, true);
    else if (!active() && !loading) play();
  }

  function skip(direction, natural = false) {
    const index = queue.indexOf(track) + direction;
    if (natural && prefs.repeat === 'One') return play();
    if (natural && index === queue.length && prefs.repeat === 'Off') return update();
    const next = queue[(index + queue.length) % queue.length];
    change(next, natural || active() || loading);
  }

  function reset() {
    save(defaults);
    list = songs;
    change(songs[0], false);
    order();
    volume(prefs.volume);
    if (session) {
      try {
        session.metadata = null;
        session.playbackState = 'none';
        session.setPositionState?.();
      } catch { /* Optional platform controls. */ }
    }
  }

  function onMedia(event) {
    if (!hasSource() || (audio.currentSrc && audio.currentSrc !== track.src)) return;
    switch (event.type) {
      case 'error':
        if (audio.error && !error) fail(audio.error.code === 3 ? 'Decoding failed' : 'Audio unavailable');
        return;
      case 'ended':
        if (audio.ended && !error) {
          stopWaiting();
          skip(1, true);
        }
        return;
      case 'loadedmetadata':
        if (pendingSeek && ready()) {
          audio.currentTime = Math.min(pendingSeek, audio.duration);
          pendingSeek = 0;
        }
        break;
      case 'timeupdate':
        notify('time');
        return;
      case 'waiting':
        if (active() && audio.readyState < 3) waitForAudio();
        break;
      case 'playing':
        if (active()) stopWaiting();
        break;
      case 'pause':
        if (audio.paused && !audio.ended) stopWaiting();
        break;
      case 'volumechange':
        if (volumeSupported && Math.round(audio.volume * 100) !== prefs.volume) {
          save({ volume: Math.round(audio.volume * 100) });
        }
        break;
    }
    update();
  }

  for (const name of ['loadedmetadata', 'durationchange', 'play', 'playing', 'pause',
    'timeupdate', 'seeking', 'seeked', 'waiting', 'ended', 'error', 'volumechange']) {
    audio.addEventListener(name, onMedia);
  }

  if (session) {
    const handlers = {
      play, pause, previoustrack: () => skip(-1), nexttrack: () => skip(1),
      seekto: event => seek(event.seekTime),
      seekbackward: event => seek(position() - (event.seekOffset || 5)),
      seekforward: event => seek(position() + (event.seekOffset || 5)),
    };
    for (const [name, handler] of Object.entries(handlers)) {
      try { session.setActionHandler(name, handler); } catch { /* Unsupported action. */ }
    }
  }
  order();
  volume(prefs.volume);
  return {
    prefs, save, status, duration, position, seek, select, skip, play, reset, volume,
    get track() { return track; },
    get error() { return error; },
    get canPause() { return active() || loading; },
    get canSetVolume() { return volumeSupported; },
    toggle() { if (active() || loading) pause(); else play(); },
    shuffle() { save({ shuffle: !prefs.shuffle }); order(); },
  };
}
