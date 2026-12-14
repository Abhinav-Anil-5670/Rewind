import { embeddedCues, parseLrc } from './timing';
import app from '../../app.json';

const normalize = value => typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
const artists = value => normalize(value).replace(/\s*(?:;|,| feat\. | ft\. )\s*/g, ';');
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
      if (Date.now() < blocked) throw new Error('Retry later');
      const delay = next - Date.now();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      if (signal.aborted) return;
      if (Date.now() < blocked) throw new Error('Retry later');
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
    const seconds = Number(response.headers.get('Retry-After')) || 60;
    defer(Math.max(1, seconds));
  }
  if (signal.aborted) return null;
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) throw new Error('API error');
  const data = await response.json();
  if (!data || typeof data.trackName !== 'string') throw new Error('Invalid record');
  return matches(data, track, duration) ? data : null;
}

// Own a single request per mounted track. A late native response may ignore abort.
export async function loadLyrics({ track, duration, db, readFile, network, signal, request = fetch,
  project = process.env.EXPO_PUBLIC_LRCLIB_PROJECT_URL, limit = sharedLimit }) {
  const metadata = await db.embedded(track.id);
  if (signal.aborted) return;
  const candidates = metadata ? metadata.lyrics : await readFile(track).catch(() => []);
  if (signal.aborted) return;
  const embedded = embeddedCues(candidates, duration);
  const settings = await db.lyricSettings(track.id).catch(() => null);
  const advance = settings?.advance || 0;
  if (signal.aborted) return;
  if (embedded.length) return { status: 'ready', cues: embedded, advance };
  const key = signature(track, duration);
  const cached = settings?.signature === key ? parseLrc(settings.lrc, duration) : [];
  if (cached.length) return { status: 'ready', cues: cached, advance };
  const info = await network();
  if (signal.aborted) return;
  if (!info.isConnected || info.isInternetReachable === false) return { status: 'offline' };
  if (!track.title || !track.artist || !track.album || track.artist === 'Unknown Artist' ||
      track.album === 'Unknown Album' || !(duration >= 1 && duration <= 3600)) return missing;
  if (!validProject(project)) return missing;
  return limit(signal, async defer => {
    if (signal.aborted) return;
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
      const data = await Promise.race([lookup(track, duration, controller.signal, request, project, defer), timeout, cancelled]);
      if (signal.aborted) return;
      if (data?.instrumental === true && !data.syncedLyrics && !data.plainLyrics) return { status: 'instrumental' };
      const cues = parseLrc(data?.syncedLyrics, duration);
      if (!cues.length || data.instrumental) return missing;
      await db.cacheLyrics(track.id, key, data.syncedLyrics).catch(() => {});
      return { status: 'ready', cues, advance };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  });
}
