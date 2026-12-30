import { snakeRows } from '../games/menus';
import { sleepMinutes } from '../audio/sleep';
import { albumKey } from '../library/catalog';
import { repeatLabels } from '../audio/queue';
import { FAVORITES, search } from '../library/collections';
import { formatTime } from '../audio/listening';
import { finishes } from '../theme/finishes';

export function frame(page = 'Home', id = null, title = page) {
  return { page, id, title, index: 0 };
}

export function stackReducer(stack, event) {
  const current = stack[stack.length - 1];
  switch (event.type) {
    case 'lyrics': return [...stack.slice(0, -1), frame('Lyrics')];
    case 'reset': return [frame()];
    case 'edited': {
      // An edit can move the selected song into a different album or artist.
      const { artist, album } = event.tags;
      const albumId = albumKey(event.tags);
      const parents = stack.slice(0, -1);
      if (parents.at(-1)?.page === 'Now Playing') return parents;
      return parents.map(item => {
        switch (item.page) {
          case 'Albums':
          case 'Cover Flow': return { ...item, selected: albumId };
          case 'Artists': return { ...item, selected: artist };
          case 'Artist': return { ...item, id: artist, title: artist, selected: albumId };
          case 'Album': return { ...item, id: albumId, title: album };
          default: return item;
        }
      });
    }
    case 'query': return [...stack.slice(0, -1), { ...current, query: event.query, viewport: undefined, reveal: {}, index: 0, selected: undefined }];
    case 'home': return stack.slice(0, 1);
    case 'back': return stack.length > 1 ? stack.slice(0, -1) : stack;
    case 'open': return [...stack.slice(0, -1), { ...current, index: event.index, selected: event.selected, viewport: event.viewport }, event.frame];
    case 'select': {
      const start = current.selected ? event.ids?.indexOf(current.selected) : -1;
      const next = event.index ?? ((start >= 0 ? start : current.index) + event.steps);
      const index = Math.max(0, Math.min(event.count - 1, next));
      return [...stack.slice(0, -1), { ...current, index, selected: event.ids?.[index], reveal: event.wheel ? {} : current.reveal }];
    }
    default: return stack;
  }
}

const link = (page, id = null, title = page) => ({ id: id ?? page, title, destination: frame(page, id, title) });
const pages = names => names.map(name => link(name));
const albumLinks = list => list.map(album => ({ ...link('Album', album.id, album.title), album }));
const trackLinks = list => list.map(track => ({ id: track.id, title: track.title, track,
  ...(track.unavailable ? { detail: 'Unavailable', action: 'options' } : {}) }));
const unique = values => [...new Set(values)].sort();
const action = (name, title) => ({ id: name, action: name, title });
export const historyActions = {
  recent: 'Clear Recently Played', counts: 'Reset Play Counts', all: 'Clear All Listening History',
};
const importRow = { id: 'import', title: 'Import Music', action: 'import' };

export function menuRows(route, settings, catalog, playback, lists = [], totals = new Map(), scanProgress, music = {}) {
  const { albums, available: tracks, songs, byId } = catalog;
  const { folder, job } = music;
  const choose = action('chooseFolder', folder ? 'Change Music Folder' : 'Choose Music Folder');
  const sync = { ...action('scanFolder', job ? 'Stop Scan' : 'Rescan Library'),
    detail: job ? job.checked + ' · +' + job.added : folder?.status === 'partial' ? 'Check access' : undefined };
  const { current, order, shuffled, repeat } = playback;
  const list = lists.find(item => item.id === (route.listId ?? route.id));
  const favorite = lists.find(item => item.id === FAVORITES)?.ids.includes(route.id);
  const position = list?.ids.indexOf(route.id) ?? -1;
  switch (route.page) {
    case 'Scanning': return [action('scanFolder', 'Stop Scan')];
    case 'Touch Setup': return [
      action('enableTouch', 'Enable touchscreen'), action('wheelOnly', 'Click wheel only'),
    ];
    case 'Welcome': return [choose, importRow, { id: 'skip', title: 'Skip for now', action: 'skip' }];
    case 'Home': return [
      ...pages(['Music', 'Cover Flow', 'Playlists', 'Now Playing']),
      tracks.length ? { id: 'shuffle', title: 'Shuffle Songs', action: 'shuffleAll' } : folder ? sync : choose,
      link('Games'), link('Settings'),
    ];
    case 'Games': return [link('Snake')];
    case 'Snake':
    case 'Difficulty':
    case 'Game Mode':
    case 'Movement Style':
    case 'High Scores':
    case 'How to Play': return snakeRows(route.page, settings, music.snake, link);
    case 'Music': return [...pages(['Artists', 'Albums']), link('Songs', null, 'All Songs'),
      ...pages(['Recently Added', 'Recently Played', 'Most Played', 'Search']), folder ? sync : choose, importRow,
      ...(tracks.length < catalog.tracks.length ? [link('Unavailable')] : [])];
    case 'Unavailable': return trackLinks(catalog.tracks.filter(t => t.unavailable));
    case 'Artists': return unique(tracks.map(t => t.artist)).map(name => link('Artist', name, name));
    case 'Artist': return albumLinks(albums.filter(a => a.tracks.some(t => t.artist === route.id)));
    case 'Albums': return albumLinks(albums);
    case 'Album': return trackLinks(albums.find(a => a.id === route.id)?.tracks ?? []);
    case 'Songs': return trackLinks(songs);
    case 'Recently Added': return trackLinks(tracks);
    case 'Recently Played':
    case 'Most Played': return (music.history?.rows ?? []).flatMap(({ trackId, plays }) => {
      const track = byId.get(trackId);
      if (!track || track.unavailable) return [];
      return [{ id: track.id, title: track.title, track,
        subtitle: route.page === 'Most Played' ? plays + (plays === 1 ? ' play' : ' plays') : undefined }];
    });
    case 'Listening History': return Object.entries(historyActions).map(([scope, title]) =>
      link('Confirm History', scope, title));
    case 'Confirm History': return [action('cancelHistory', 'Cancel'), action('clearHistory', 'Confirm')];
    case 'Search': {
      const results = trackLinks(search(songs, route.query ?? '')).map(row => ({ ...row, subtitle: row.track.artist }));
      if (settings.touchscreen !== false) return results;
      return [action('searchInput', 'Enter search'), ...(route.query ? [action('clearSearch', 'Clear search')] : []),
        ...results, ...(!songs.length ? [importRow] : [])];
    }
    case 'Playlists': return [
      action('create', 'New Playlist'),
      ...lists.map(item => ({ ...link('Playlist', item.id, item.name), id: 'list-' + item.id, detail: String(item.ids.length) })),
      { ...link('Queue'), detail: String(order.length) }, link('Recently Added'),
    ];
    case 'Playlist': return !list ? [] : [
      ...trackLinks(list.ids.map(id => byId.get(id)).filter(Boolean)),
      { ...link('Add Songs', list.id), id: 'addSongs' },
      ...(list.id === FAVORITES ? [] : [action('rename', 'Rename Playlist'), action('deleteList', 'Delete Playlist…')]),
    ];
    case 'Add Songs': {
      const members = new Set(list?.ids);
      return trackLinks(songs).map(row => ({
        ...row, checked: members.has(row.id), subtitle: row.track.artist, action: 'membership',
      }));
    }
    case 'Add to Playlist': return [
      action('create', 'New Playlist'),
      ...lists.map(item => ({ ...action('membership', item.name), id: 'list-' + item.id,
        listId: item.id, checked: item.ids.includes(route.id) })),
    ];
    case 'Listening Stats': return trackLinks(songs.filter(song => totals.get(song.id) > 0)
      .sort((a, b) => totals.get(b.id) - totals.get(a.id))).map(row => ({
        ...row, detail: formatTime(totals.get(row.id)),
      }));
    case 'Queue': return trackLinks(order.map(id => byId.get(id)).filter(Boolean));
    case 'Sleep Timer': {
      const selected = playback.sleep?.track ? 'song' : playback.sleep?.minutes ?? 0;
      return [0, ...sleepMinutes, 'song'].map(option => ({
        id: 'timer-' + option, action: 'timer', option, checked: option === selected,
        title: option === 'song' ? 'End of current song' : option ? option + ' minutes' : 'Off',
        disabled: option === 'song' && (!current || !!playback.error || playback.ended || playback.loading),
      }));
    }
    case 'Playback Options':
    case 'Playback': return [
      { id: 'shuffle', title: 'Shuffle', detail: shuffled ? 'On' : 'Off', action: 'shuffle' },
      { id: 'repeat', title: 'Repeat', detail: repeatLabels[repeat], action: 'repeat' },
      ...(route.page === 'Playback Options' ? [
        action('lyrics', 'Show Lyrics'), { ...link('Sleep Timer'), timer: playback.sleep ?? null },
        action('trackActions', 'Track Options'),
      ] : [link('Queue')]),
    ];
    case 'Track': return [
      ...(route.fromPlayer && route.id === current ? [action('lyrics', 'Show Lyrics')] : []),
      ...(position > 0 ? [action('up', 'Move Up')] : []),
      ...(position >= 0 && position < list.ids.length - 1 ? [action('down', 'Move Down')] : []),
      ...(position >= 0 && list.id !== FAVORITES ? [action('removeMember', 'Remove from Playlist')] : []),
      action('favorite', favorite ? 'Remove from Favorites' : 'Add to Favorites'),
      link('Add to Playlist', route.id),
      action('edit', 'Edit Song'),
      ...(route.id === current || byId.get(route.id)?.unavailable ? [] : [
        { id: 'next', title: 'Play Next', action: 'next' },
        { id: 'append', title: 'Add to End', action: 'append' },
      ]),
      ...(order.includes(route.id) ? [{ id: 'remove', title: 'Remove from Queue', action: 'remove' }] : []),
      { id: 'delete', title: 'Delete from Library…', action: 'delete' },
    ];
    case 'Settings': return [
      ...(job ? [sync] : [choose, ...(folder ? [sync] : [])]),
      ...(folder ? [{ ...action('folderInfo', folder.name), subtitle: 'Music folder · Scan details' }] : []),
      { ...link('Appearance'), detail: settings.theme }, link('Playback'),
      { ...action('touchscreen', 'Touchscreen Controls'), detail: settings.touchscreen === false ? 'Off' : 'On' },
      { id: 'haptics', title: 'Wheel haptics', detail: settings.haptics ? 'On' : 'Off', action: 'haptics' },
      { ...action('sound', 'Wheel sound'), detail: settings.wheelSound ? 'On' : 'Off' },
      { ...action('wheelVolume', 'Wheel sound volume'), value: settings.wheelVolume ?? 100, disabled: !settings.wheelSound },
      link('Listening Stats'), link('Listening History'), link('Storage'), importRow,
      { ...action('rescan', scanProgress ? 'Stop Rescan' : 'Rescan Metadata'), detail: scanProgress },
      link('Game Settings', null, 'Games'), link('Widgets'), link('About'), link('Third-party notices'), action('reset', 'Reset Rewind…'),
    ];
    case 'Game Settings': return [
      { ...action('gameSounds', 'Game Sounds'), disabled: music.gameAudioAvailable === false,
        detail: music.gameAudioAvailable === false ? 'Unavailable' : settings.gameSounds === false ? 'Off' : 'On' },
      { ...action('gameVolume', 'Game Sound Volume'), value: settings.gameVolume ?? 45, disabled: music.gameAudioAvailable === false || settings.gameSounds === false },
      { ...action('gameHaptics', 'Game Haptics'), detail: settings.gameHaptics === false ? 'Off' : 'On' },
    ];
    case 'Third-party notices':
      return Object.keys(require('../legal/THIRD_PARTY_NOTICES')).map(name => link('Notice', name, name));
    case 'Appearance': return Object.keys(finishes).map(name => ({
      id: name, title: name, action: 'theme', checked: name === settings.theme,
    }));
    default: return [];
  }
}
