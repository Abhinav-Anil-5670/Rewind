import { embeddedCues, parseLrc } from './timing';
import app from '../../app.json';

const normalize = value => typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
const artists = value => normalize(value).replace(/\s*(?:;|,| feat\.? | ft\.? )\s*/g, ';');
const missing = { status: 'missing' };
export function validProject(value) {
  try {
    if (typeof value !== 'string' || !/^https:\/\//.test(value) || /[\s()]/.test(value)) return false;
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.includes('.') &&
      !/(^|\.)(localhost|local|invalid|test|example|example\.(com|org|net))$/i.test(url.hostname) &&
      !/^[\d.]+$/.test(url.hostname) && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

// Shared across track changes and retries. Never queue a retry automatically.
export function createLimiter() {
  let tail = Promise.resolve(), next = 0, blocked = 0;
  return (signal, task) => {
    const run = tail.then(async () => {
      if (signal.aborted) return;
      if (Date.now() < blocked) throw Object.assign(new Error('Retry later'), { status: 429 });
      const delay = next - Date.now();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      if (signal.aborted) return;
      if (Date.now() < blocked) throw Object.assign(new Error('Retry later'), { status: 429 });
      try {
        return await task(seconds => {
          blocked = Math.max(blocked, Date.now() + seconds * (1000 + Math.random() * 300));
        });
      } finally {
        // Stay below ~90 requests/minute even with near-instant responses.
        next = Date.now() + 750;
      }
    });
    tail = run.catch(() => {});
    return run;
  };
}
const sharedLimit = createLimiter();

export function signature(track, duration) {
  return JSON.stringify([normalize(track.title), artists(track.artist), normalize(track.album), Math.round(duration)]);
}

function matches(data, track, duration) {
  return normalize(data?.trackName) === normalize(track.title) &&
    artists(data.artistName) === artists(track.artist) &&
    normalize(data.albumName) === normalize(track.album) &&
    Number.isFinite(data.duration) && Math.abs(data.duration - duration) <= 2;
}

async function lookup(track, duration, signal, request, project, defer) {
  const query = { track_name: track.title, artist_name: track.artist.replace(/;\s*/g, ', '),
    album_name: track.album, duration: Math.round(duration) };
  const params = Object.entries(query).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  const client = app.expo.name + ' v' + app.expo.version + ' (' + project + ')';
  const response = await request('https://lrclib.net/api/get?' + params, {
    signal, headers: { Accept: 'application/json', 'Lrclib-Client': client },
  });
  if (response.status === 404) return null;
  if ([429, 503].includes(response.status)) {
    const retry = response.headers.get('Retry-After');
    const seconds = Number(retry) || (Date.parse(retry) - Date.now()) / 1000 || 60;
    defer(Math.max(1, seconds));
  }
  if (signal.aborted) return null;
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) throw Object.assign(new Error('API error'), { status: response.status });
  const data = await response.json();
  if (!data || typeof data.trackName !== 'string') throw new Error('Invalid record');
  return matches(data, track, duration) ? data : null;
}

// Only confirmed misses are suppressed, scoped to the current library session.
const misses = new WeakMap();

export async function loadLyrics({ track, duration, db, readFile, network, signal, request = fetch,
  project = process.env.EXPO_PUBLIC_LRCLIB_PROJECT_URL, limit = sharedLimit, refresh = false }) {
  const key = signature(track, duration);
  const settings = await db.lyricSettings(track.id).catch(() => null);
  if (signal.aborted) return;
  const matchesCache = settings?.signature === key;
  const cached = matchesCache ? parseLrc(settings.lrc, duration) : [];
  const online = cues => ({ status: 'ready', source: 'lrclib', cues,
    advance: matchesCache ? settings.onlineAdvance || 0 : 0 });
  if (cached.length) return online(cached);

  const known = track.title && track.artist && track.album && track.artist !== 'Unknown Artist' &&
    track.album !== 'Unknown Album' && duration >= 1 && duration <= 3600;
  if (!misses.has(db)) misses.set(db, new Map());
  const recent = misses.get(db);
  let fallback = missing;
  let failure;
  try {
    const info = await network();
    if (signal.aborted) return;
    if (!info.isConnected || info.isInternetReachable === false) fallback = { status: 'offline' };
    else if (known && validProject(project) && (refresh || !(recent.get(key) > Date.now()))) {
      const data = await limit(signal, defer => fetchRecord(track, duration, signal, request, project, defer));
      if (signal.aborted) return;
      const cues = parseLrc(data?.syncedLyrics, duration);
      if (cues.length && !data.instrumental) {
        recent.delete(key);
        await db.cacheLyrics(track.id, key, data.syncedLyrics).catch(() => {});
        return signal.aborted ? undefined : online(cues);
      }
      if (data?.instrumental === true && !data.syncedLyrics && !data.plainLyrics) {
        fallback = { status: 'instrumental' };
      } else {
        if (recent.size >= 256) recent.delete(recent.keys().next().value);
        recent.set(key, Date.now() + 600000);
      }
    }
  } catch (error) { failure = error; }
  if (signal.aborted) return;
  const metadata = await db.embedded(track.id).catch(() => null);
  if (signal.aborted) return;
  const candidates = metadata?.lyrics ?? await readFile(track).catch(() => []);
  if (signal.aborted) return;
  const cues = embeddedCues(candidates, duration);
  if (cues.length) return { status: 'ready', source: 'embedded', cues, advance: settings?.advance || 0 };
  if (failure) throw failure;
  return fallback;
}

async function fetchRecord(track, duration, signal, request, project, defer) {
  const controller = new AbortController();
  let cancel;
  const cancelled = new Promise(resolve => { cancel = resolve; });
  const stop = () => { controller.abort(); cancel(); };
  signal.addEventListener('abort', stop);
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(new Error('Timeout')); }, 9000);
    });
    return await Promise.race([lookup(track, duration, controller.signal, request, project, defer), timeout, cancelled]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}
