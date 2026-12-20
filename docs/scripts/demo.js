(() => {
  const get = id => document.getElementById(id);
  const player = get('player');
  const screen = get('screen');
  const wheel = player.querySelector('.wheel');
  const albums = [
    ['Dune Telegraph', 'Nila Kite'],
    ['Paper Tides', 'June Meridian'],
    ['Night Bearings', 'Lumen Fold'],
  ];
  const songs = [
    { title: 'Sunset Courier', album: 0, lines: ['A red stamp on the horizon', 'A letter made of light', 'I read it on the last bus', 'And fold it into night'] },
    { title: 'Copper Miles', album: 0, lines: ['Count the copper mileposts', 'Watch the window glow', 'Another bend in the wire', 'One more town to go'] },
    { title: 'Inland Ferry', album: 1, lines: ['Every boat is paper', 'Every sail a page', 'The pier is just a pencil', 'Drawing out the day'] },
    { title: 'Orbit in Ink', album: 2, lines: ['We drew a little orbit', 'Around the station clock', 'The stars came out in ink', 'The moon was drawn in chalk'] },
    { title: 'Signal Garden', album: 2, lines: ['I planted an antenna', 'In a little pot of rain', 'It grew a silver chorus', 'Against the windowpane'] },
  ];
  const home = 'Main Menu';
  const now = 'Now Playing';
  const themes = ['Silver', 'Midnight', 'Retro'];
  const menu = ['All Songs', 'Albums', now, 'Lyrics', 'Themes'];
  const duration = 32;
  let page, cursor, history, song, elapsed, timer, finish;
  let gesture;
  let suppressClick = false;

  const playing = () => timer !== null;
  const albumIndex = () => albums.findIndex(([name]) => name === page);
  function items() {
    if (page === home) return menu;
    if (page === 'Themes') return themes;
    if (page === 'Albums') return albums.map(([name]) => name);
    if (page === now || page === 'Lyrics') return ['Toggle lyrics'];
    return songs.filter(track => page === 'All Songs' || track.album === albumIndex()).map(track => track.title);
  }

  // Only the fixed local catalog is used in screen markup.
  function cover(index) {
    return '<span aria-hidden="true" class="sleeve art' + index + '"></span>';
  }
  function render(announce = true) {
    const focusedRow = screen.contains(document.activeElement);
    const track = songs[song];
    const [album, artist] = albums[track.album];
    const options = items();
    const playback = page === now || page === 'Lyrics';
    const status = playing() ? 'Playing' : 'Paused';
    get('screen-title').textContent = page;
    get('counter').textContent = playback ? status : (cursor + 1) + ' / ' + options.length;
    get('play').setAttribute('aria-pressed', String(playing()));
    player.dataset.finish = finish;

    if (playback) {
      const info = page === now
        ? `<div class="track-info">${cover(track.album)}<div>${track.title}<small>${artist}</small><small>${album}</small></div></div>`
        : '<div class="verse"></div>';
      screen.innerHTML = `<div class="playback">${info}
        <button class="switch">${page === now ? 'Show Lyrics' : now}</button>
        <progress aria-label="Track position" max="${duration}"></progress>
        <div class="times"><span></span><span></span></div></div>`;
      updateTime();
    } else {
      screen.innerHTML = '<ul aria-labelledby="screen-title">' + options.map((item, index) => {
        const art = page === 'Albums' ? cover(index) : '';
        const symbol = page === 'Themes' && finish === item ? '✓' : '›';
        return `<li><button class="entry" data-index="${index}" aria-current="${cursor === index}" tabindex="${cursor === index ? 0 : -1}">
          ${art}${item}<span aria-hidden="true">${symbol}</span></button></li>`;
      }).join('') + '</ul>';
      if (page === home) {
        screen.innerHTML += `<div class="album">${cover(track.album)}${album}<small>${artist}</small></div>`;
      }
    }
    if (focusedRow) screen.querySelector('[aria-current=true], .switch').focus({ preventScroll: true });
    if (announce) {
      get('announce').textContent = [page, playback ? track.title : options[cursor], finish, status].join(', ');
    }
  }

  function updateTime() {
    const bar = screen.querySelector('progress');
    if (!bar) return;
    const time = seconds => '0:' + String(seconds).padStart(2, '0');
    bar.value = elapsed;
    screen.querySelector('.times span').textContent = time(elapsed);
    screen.querySelector('.times span:last-child').textContent = '−' + time(duration - elapsed);
    const verse = screen.querySelector('.verse');
    if (verse) {
      const line = Math.floor(elapsed * 4 / duration);
      if (verse.dataset.line === String(line)) return;
      verse.dataset.line = line;
      verse.innerHTML = songs[song].lines.map((text, index) =>
        index === line ? '<strong>' + text + '</strong>' : '<div>' + text + '</div>').join('');
    }
  }
  function setPlaying(enabled) {
    clearInterval(timer);
    timer = enabled ? setInterval(() => {
      elapsed++;
      if (elapsed === duration) {
        song = (song + 1) % songs.length;
        elapsed = 0;
        render(false);
      } else updateTime();
    }, 1000) : null;
  }
  function openPage(next, index = 0) {
    history.push({ page, cursor });
    page = next;
    cursor = index;
    render();
  }
  function back() {
    if (history.length) {
      ({ page, cursor } = history.pop());
      render();
    }
  }
  function select() {
    const item = items()[cursor];
    if (page === home || page === 'Albums') openPage(item, item === 'Themes' ? themes.indexOf(finish) : 0);
    else if (page === 'Themes') {
      finish = item;
      back();
    } else if (page === now) openPage('Lyrics');
    else if (page === 'Lyrics') {
      if (history.at(-1)?.page === now) back();
      else {
        page = now;
        render();
      }
    } else {
      song = songs.findIndex(track => track.title === item);
      elapsed = 0;
      setPlaying(true);
      openPage(now);
    }
  }
  function browse(steps) {
    if (page === now || page === 'Lyrics') {
      elapsed = Math.max(0, Math.min(duration - 1, elapsed + steps));
      updateTime();
    } else {
      const count = items().length;
      cursor = ((cursor + steps) % count + count) % count;
      render();
    }
  }
  function changeSong(direction) {
    song = (song + direction + songs.length) % songs.length;
    elapsed = 0;
    if (page === 'Lyrics' || page === now) render();
    else openPage(now);
  }
  function togglePlayback() {
    setPlaying(!playing());
    if (page === 'Lyrics' || page === now) render();
    else openPage(now);
  }
  function reset() {
    setPlaying(false);
    history = [];
    page = home;
    cursor = song = elapsed = 0;
    finish = themes[0];
    render(false);
  }
  screen.addEventListener('click', event => {
    const row = event.target.closest('button');
    if (!row) return;
    if (row.dataset.index) cursor = Number(row.dataset.index);
    select();
  });
  get('reset').addEventListener('click', () => {
    reset();
    player.focus();
    get('announce').textContent = 'Demo reset. Main Menu, All Songs.';
  });
  document.querySelectorAll('.finishes a').forEach(link => {
    link.href = '#player';
    link.addEventListener('click', () => {
      finish = link.dataset.theme;
      render();
      player.focus({ preventScroll: true });
    });
  });

  const actions = { menu: back, select, prev: () => changeSong(-1), next: () => changeSong(1), play: togglePlayback };
  const keys = {
    ArrowUp: () => browse(-1), ArrowDown: () => browse(1), ArrowLeft: actions.prev,
    ArrowRight: actions.next, Enter: select, Escape: back, ' ': togglePlayback,
  };
  player.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey || !Object.hasOwn(keys, event.key)) return;
    if (event.key === 'Enter' && event.target.closest('button')) return;
    event.preventDefault();
    if (event.repeat && !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    // After browsing from a wheel button, Enter should choose the new row.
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

  reset();
  for (const id of ['player', 'simulation', 'guide', 'reset', 'try-theme']) {
    get(id).hidden = false;
  }
})();
