import { albums, songs, sample } from '../assets/demo/library.js';
import { createPlayback, repeats, themes } from './audio.js';

const get = id => document.getElementById(id);
const player = get('player');
const screen = get('screen');
const wheel = player.querySelector('.wheel');
const home = 'Main Menu';
const now = 'Now Playing';
const lyrics = 'Sample Lyrics';
const options = 'Playback Options';
const menu = ['All Songs', 'Albums', now, lyrics, 'Themes'];
const byAlbum = albums.map((_, i) => songs.filter(track => track.album === i));
const history = [];
let page = home;
let cursor = 0;
let mode = 'Volume';
let gesture;
let suppressClick = false;
const music = createPlayback(get('music'), onPlayback);
const prefs = music.prefs;
const tracks = () => page === 'All Songs' ? songs : byAlbum[albums.findIndex(album => album.title === page)];
const playback = () => page === now || page === lyrics;
const time = value => Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0');

function items() {
  if (page === home) return menu;
  if (page === 'Themes') return themes;
  if (page === 'Albums') return albums.map(album => album.title);
  if (page === options) return ['Shuffle', 'Repeat', lyrics];
  if (playback()) return [];
  return tracks().map(track => track.title);
}

function announce(message) {
  get('announce').textContent = message;
}

function cover(index) {
  return '<span aria-hidden="true" class="sleeve art' + index + '"></span>';
}

function renderList() {
  const rows = items();
  const track = music.track;
  const settings = [prefs.shuffle ? 'On' : 'Off', prefs.repeat];
  get('counter').textContent = (cursor + 1) + ' / ' + rows.length;
  screen.innerHTML = '<ul aria-labelledby="screen-title">' + rows.map((item, index) => {
    const art = page === 'Albums' ? cover(index) : '';
    const setting = page === options && settings[index];
    const checked = page === 'Themes' && prefs.theme === item;
    const symbol = checked ? '✓' : item === track.title ? '♪' : '›';
    return `<li><button class="entry" data-index="${index}" aria-current="${cursor === index}" tabindex="${cursor === index ? 0 : -1}">
      ${art}${item}<span aria-hidden="${!setting}">${setting || symbol}</span></button></li>`;
  }).join('') + '</ul>';
  if (page === home) {
    screen.innerHTML += `<div class="album">${cover(track.album)}${track.albumTitle}<small>${track.artist}</small></div>`;
  }
}

function renderPlayback() {
  const track = music.track;
  const info = page === now
    ? `<div class="track-info">${cover(track.album)}<div>${track.title}<small>${track.artist}</small>
       <small>${track.albumTitle}</small><small>${track.genre} · Instrumental</small></div></div>`
    : `<div class="verse"><small>Example only · Instrumental track</small>
       ${sample.map((line, index) => `<button data-line="${index}">${line}</button>`).join('')}</div>`;
  screen.innerHTML = `<div class="playback">${info}
    <div class="tools"><button class="switch" id="mode"></button>
    <button class="switch" id="more">${page === now ? 'Options' : now}</button></div>
    <input type="range" id="adjust" min="0">
    <div class="times"><span></span><span></span></div>
    <button id="retry" hidden></button></div>`;
  updateControls();
}

function render(speak = true) {
  const focused = screen.contains(document.activeElement);
  const focusId = focused && document.activeElement.id;
  player.dataset.finish = prefs.theme;
  get('screen-title').textContent = page;
  if (playback()) renderPlayback();
  else renderList();
  if (focused) {
    const target = (focusId && get(focusId)) || screen.querySelector('[aria-current=true], .switch');
    target?.focus({ preventScroll: true });
  }
  if (speak) announce([page, playback() ? music.track.title : items()[cursor], music.status()].join(', '));
}

function updateTime() {
  if (!playback()) return;
  const position = music.position();
  const duration = music.duration();
  screen.querySelector('.times span').textContent = time(position);
  screen.querySelector('.times span:last-child').textContent = '−' + time(Math.max(0, duration - position));
  if (mode === 'Seek' || page === lyrics) {
    get('adjust').max = duration;
    get('adjust').value = position;
    get('adjust').setAttribute('aria-valuetext', time(position) + ' of ' + time(duration));
  }
  if (page === lyrics) {
    const line = Math.min(sample.length - 1, Math.floor(position * sample.length / duration));
    for (const row of screen.querySelectorAll('[data-line]')) {
      row.setAttribute('aria-current', String(Number(row.dataset.line) === line));
    }
  }
}

function updateControls() {
  get('play').setAttribute('aria-label', music.canPause ? 'Pause' : 'Play');
  get('play').setAttribute('aria-pressed', String(music.canPause));
  if (!playback()) return;
  get('counter').textContent = music.status();
  const slider = get('adjust');
  const volume = mode === 'Volume' && page === now;
  get('mode').textContent = volume ? 'Volume ' + prefs.volume + '%' : 'Seek';
  get('mode').disabled = !music.canSetVolume || page === lyrics;
  slider.setAttribute('aria-label', volume ? 'Volume' : 'Track position');
  slider.step = volume ? '1' : '0.1';
  if (volume) {
    slider.max = 100;
    slider.value = prefs.volume;
    slider.setAttribute('aria-valuetext', prefs.volume + '%');
  }
  get('retry').hidden = !music.error;
  get('retry').textContent = music.error ? music.error + ' · Retry' : '';
  updateTime();
}

function onPlayback(type) {
  if (type === 'time') return updateTime();
  if (type === 'track') {
    render(false);
    announce(music.track.title + ', ' + music.track.artist);
  }
  updateControls();
  if (music.error) announce(music.error + '. Press play to retry.');
}

function openPage(next, index = 0) {
  history.push({ page, cursor });
  page = next;
  cursor = index;
  if (page === now) mode = music.canSetVolume ? 'Volume' : 'Seek';
  render();
}

function back() {
  if (history.length) {
    ({ page, cursor } = history.pop());
    render();
  }
}

function setTheme(theme) {
  music.save({ theme });
  player.dataset.finish = theme;
  announce(theme + ' theme');
}

function switchMode() {
  if (!music.canSetVolume) return;
  mode = mode === 'Volume' ? 'Seek' : 'Volume';
  updateControls();
  announce(mode);
}

function select() {
  const item = items()[cursor];
  if (page === home || page === 'Albums') openPage(item, item === 'Themes' ? themes.indexOf(prefs.theme) : 0);
  else if (page === 'Themes') {
    setTheme(item);
    back();
  } else if (page === now) switchMode();
  else if (page === lyrics) {
    if (history.at(-1)?.page === now) back();
    else {
      page = now;
      mode = music.canSetVolume ? 'Volume' : 'Seek';
      render();
    }
  } else if (page === options) {
    if (item === lyrics) return openPage(lyrics);
    if (item === 'Shuffle') music.shuffle();
    if (item === 'Repeat') music.save({ repeat: repeats[(repeats.indexOf(prefs.repeat) + 1) % repeats.length] });
    render(false);
    announce(screen.querySelector('[aria-current=true]').innerText);
  } else {
    const list = tracks();
    music.select(list[cursor], list);
    openPage(now);
  }
}

function browse(steps) {
  if (playback()) {
    if (page === now && mode === 'Volume') music.volume(prefs.volume + steps * 5);
    else music.seek(music.position() + steps * 2);
    updateControls();
  } else {
    const count = items().length;
    cursor = ((cursor + steps) % count + count) % count;
    render();
  }
}

screen.addEventListener('input', event => {
  if (event.target.id !== 'adjust') return;
  const value = event.target.valueAsNumber;
  if (mode === 'Volume' && page === now) music.volume(value);
  else music.seek(value);
  updateControls();
});

screen.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.id === 'retry') return music.play();
  if (button.id === 'more' && page === now) return openPage(options);
  if (button.dataset.line) return music.seek(Number(button.dataset.line) * music.duration() / sample.length);
  if (button.dataset.index) cursor = Number(button.dataset.index);
  select();
});

get('reset').addEventListener('click', () => {
  history.length = 0;
  page = home;
  cursor = 0;
  music.reset();
  render(false);
  player.focus();
  announce('Demo reset. Main Menu, All Songs.');
});

document.querySelectorAll('.finishes a').forEach(link => {
  link.href = '#player';
  link.addEventListener('click', () => {
    setTheme(link.dataset.theme);
    if (page === 'Themes') render(false);
    player.focus({ preventScroll: true });
  });
});

function transport(command) {
  command();
  if (!playback() && page !== options) openPage(now);
}

const actions = {
  menu: back, select,
  prev: () => transport(() => music.skip(-1)),
  next: () => transport(() => music.skip(1)),
  play: () => transport(music.toggle),
};
const keys = {
  ArrowUp: () => browse(playback() ? 1 : -1), ArrowDown: () => browse(playback() ? -1 : 1),
  ArrowLeft: actions.prev, ArrowRight: actions.next, Enter: select, Escape: back, ' ': actions.play,
};
player.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || !Object.hasOwn(keys, event.key)) return;
  if (event.key === 'Enter' && event.target.closest('button')) return;
  if (event.key.startsWith('Arrow') && event.target.id === 'adjust') return;
  event.preventDefault();
  if (event.repeat && !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
  if (wheel.contains(event.target) && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
    player.focus({ preventScroll: true });
  }
  keys[event.key]();
});

wheel.addEventListener('click', event => {
  if (event.detail && suppressClick) return;
  const button = event.target.closest('button');
  if (button) actions[button.id]();
});
wheel.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  suppressClick = false;
  if (event.target.id === 'select') return;
  const rect = wheel.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  gesture = {
    id: event.pointerId, x, y, inner: rect.width * .18, remainder: 0,
    angle: Math.atan2(event.clientY - y, event.clientX - x),
  };
  event.target.setPointerCapture(event.pointerId);
});
wheel.addEventListener('pointermove', event => {
  if (!gesture || gesture.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (Math.hypot(dx, dy) < gesture.inner) {
    gesture.angle = null;
    return;
  }
  const angle = Math.atan2(dy, dx);
  if (gesture.angle !== null) {
    const delta = angle - gesture.angle;
    // Shortest signed arc across the wrap point. Keep fractional detents.
    gesture.remainder += Math.atan2(Math.sin(delta), Math.cos(delta));
    const step = Math.PI / 10;
    const steps = Math.trunc(gesture.remainder / step);
    if (steps) {
      gesture.remainder -= steps * step;
      suppressClick = true;
      player.focus({ preventScroll: true });
      browse(steps);
    }
  }
  gesture.angle = angle;
});
function endGesture(event) {
  if (gesture?.id === event.pointerId) gesture = null;
}
wheel.addEventListener('lostpointercapture', endGesture);
wheel.addEventListener('pointercancel', endGesture);
wheel.addEventListener('pointerup', endGesture);

render(false);
updateControls();
for (const id of ['player', 'demo-copy', 'guide', 'reset', 'try-theme']) get(id).hidden = false;
