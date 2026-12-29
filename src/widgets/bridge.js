import { recentPublisher } from './recent';
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

function nativeBridge() {
  if (Platform.OS !== 'android') return null;
  try { return requireOptionalNativeModule?.('RewindWidgets'); } catch { return null; }
}

const bridge = nativeBridge();
const cover = /^[a-f0-9]{64}\.(jpg|png|webp)$/;
const text = (value, fallback) => value?.trim()?.slice(0, 200) || fallback;

// No paths, queue contents, lyrics or play counts cross this boundary.
// Native code supplies the moving clock, speed and actual playing state.
export function widgetMetadata(engine, theme) {
  const { current, repeat, shuffled, order, loading, ended, error, sleep, historyRevision } = engine.getState();
  const { byId, songs } = engine.catalog;
  const song = byId.get(current);
  const usable = song && !song.unavailable && !error;
  return {
    version: 1, theme, library: songs.length > 0, repeat, shuffled: !!shuffled,
    trackId: usable ? song.id : null,
    title: usable ? text(song.title, 'Unknown Title') : '',
    artist: usable ? text(song.artist, 'Unknown Artist') : '',
    album: usable ? text(song.album, 'Unknown Album') : '',
    artwork: usable && song.cover && cover.test(song.artwork) ? song.artwork : null,
    index: usable ? engine.nativeOrder?.indexOf(current) ?? -1 : -1,
    count: order.length, unavailable: !!current && !usable, loading: !!loading, ended: !!ended,
    boundary: !!sleep?.track, history: historyRevision || 0,
    controls: !!engine.mediaKey,
  };
}

// Only commands that need Playback's own initialization or queue logic arrive
// here. Native transport never also sends an event for the same tap.
export function connectWidgets(engine, theme, native = bridge) {
  if (!native) return;
  const publish = recentPublisher(engine, native);
  let playlist, last, order, alive = true, queued = false, revision = 0;
  function sync() {
    queued = false;
    if (!alive || engine.closed) return;
    try {
      publish();
      const state = widgetMetadata(engine, theme);
      const json = JSON.stringify(state);
      const next = engine.native;
      if (last === json && playlist === next && order === engine.nativeOrder) return;
      revision++;
      if (next) native.bindPlayer(next, json, revision);
      else native.idle(json, revision);
      playlist = next;
      order = engine.nativeOrder;
      last = json;
    } catch { /* A missing or incompatible optional bridge cannot break audio. */ }
  }
  // Playback.load updates transport before assigning its replacement playlist.
  // Coalesce synchronous notifications and read the final instance.
  const unsubscribe = engine.subscribe(() => {
    if (!queued) {
      queued = true;
      Promise.resolve().then(sync);
    }
  });
  let command, lastSerial = 0;
  try {
    command = native.addListener('transport', event => {
      if (!alive || engine.closed || !playlist || playlist !== engine.native ||
          event.revision !== revision || !Number.isSafeInteger(event.serial) || event.serial <= lastSerial ||
          event.trackId !== engine.getState().current || engine.pending || engine.seeking) return;
      lastSerial = event.serial;
      if (event.action === 'PLAY' && !engine.wantsPlayback()) engine.toggle();
      if (event.action === 'NEXT') engine.skip(1);
      if (event.action === 'PREVIOUS') engine.skip(-1);
    });
    sync();
  } catch { /* Expo Go and older native binaries remain usable. */ }
  return {
    refresh(nextTheme) { theme = nextTheme; sync(); },
    close() {
      alive = false;
      unsubscribe();
      command?.remove();
      try { native.detach(); } catch { /* Runtime already released. */ }
    },
  };
}

export function listenForWidgetOpen(open, native = bridge) {
  if (!native) return;
  function consume() {
    const route = native.consumeDestination?.() ?? (native.consumeNowPlaying?.() ? 'NOW_PLAYING' : null);
    if (route === 'MAIN_MENU' || route === 'NOW_PLAYING' || route === 'RECENT') open(route);
    else if (typeof route === 'string' && /^CARD:[a-f0-9]{64}$/.test(route)) open('CARD', route.slice(5));
  }
  const subscription = native.addListener('destination', consume);
  consume();
  return () => subscription.remove();
}

export function widgetRows(native = bridge) {
  const supported = !!native?.installedWidgets;
  const help = supported
    ? 'Hold an empty area of the Android home screen, select Widgets, then Rewind. Choose Mini Player (2×2), Classic Now Playing (4×2), Pocket iPod (4×4) or Recently Played (4×2). Select an installed widget below to customize it.'
    : 'Home screen widgets require a native Rewind Android build. They are unavailable on iOS and in Expo Go.';
  const rows = [{ id: 'widgetHelp', title: supported ? 'How to add widgets' : 'Android build required', action: 'widgetHelp', help }];
  if (supported) {
    for (const widget of native.installedWidgets()) {
      rows.push({ id: 'widget-' + widget.id, title: widget.title + ' #' + widget.id,
        subtitle: widget.theme, widgetId: Number(widget.id), action: 'widget' });
    }
  }
  return rows;
}

export function configureWidget(id) {
  bridge?.configureWidget?.(id);
}
