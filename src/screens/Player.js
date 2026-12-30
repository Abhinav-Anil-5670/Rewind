import { gameAudioAvailable } from '../games/feedback';
import SnakeScreen from '../games/SnakeScreen';
import { available } from '../library/files';
import { selectRecent } from '../widgets/recent';
import { listenForWidgetOpen, widgetRows, configureWidget } from '../widgets/bridge';
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Alert, Keyboard, BackHandler, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInLeft, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import SleepIndicator from '../components/SleepIndicator';
import DeviceShell from '../components/DeviceShell';
import ClickWheel from '../components/ClickWheel';
import MenuList from '../components/MenuList';
import { frame, menuRows, stackReducer } from '../navigation/menu';
import { LibraryContext, useLibrarySession } from '../store/LibraryContext';
import { folderHelp } from '../library/folderAccess';
import { useHistory } from '../store/useHistory';
import { useLibrary } from '../store/useLibrary';
import { finishes } from '../theme/finishes';
import CoverFlow from './CoverFlow';
import { HomeSleeve } from './RecordDetails';
import Lyrics from './Lyrics';
import NowPlaying from './NowPlaying';
import LibraryEditor from './LibraryEditor';
import { LibraryInfo, SearchBox } from './LibraryInfo';
import { useLibraryActions } from './useLibraryActions';
import { adjustmentSteps, wheelLevel } from '../audio/clicks';
import { formatTime } from '../audio/listening';

const emptyPlayback = {};
const idle = () => () => {};
const noClock = () => null;

export default class Player extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <Startup error retry={() => this.setState({ failed: false })} />;
    }
    return <LibraryRoot />;
  }
}

function LibraryRoot() {
  const library = useLibrary();
  if (!library.session) return <Startup error={library.error} retry={library.retry} />;
  return <LibraryContext.Provider value={library}><Ready /></LibraryContext.Provider>;
}

function Startup({ error, retry }) {
  return <DeviceShell finish={finishes.Silver}
    renderScreen={() => <View style={styles.centered}>
      <Text style={styles.heading}>{error ? 'Could not open library' : 'Opening library…'}</Text>
      {error && <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}><Text>Try again</Text></Pressable>}
    </View>}
    renderWheel={diameter => <ClickWheel diameter={diameter} finish={finishes.Silver} canSelect={error}
      onKey={key => { if (error && key === 'select') retry(); }} onStep={() => {}} />} />;
}

function Ready() {
  const library = useLibrarySession();
  const { session, configure, progress, importMusic, cancelImport, playClick, rescan, scanProgress, musicFolder } = library;
  const { catalog, engine, settings } = session;
  const { albums, byId, songs } = catalog;
  const playback = useSyncExternalStore(engine.subscribe, engine.getState);
  const [stack, dispatch] = useReducer(stackReducer, [frame()]);
  const [seekMode, setSeekMode] = useState(false);
  const [backward, setBackward] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const editorRef = useRef(null);
  const infoRef = useRef(null);
  const searchInput = useRef(null);
  const menu = useRef(null);
  const lastTick = useRef(0);
  const reduced = useReducedMotion();
  const preparing = settings.touchSetup && musicFolder?.job?.initial;
  const setup = settings.touchSetup && !preparing && !progress;
  const touchscreen = setup || settings.touchscreen !== false;
  const intro = !settings.welcomed ? 'Welcome' : preparing ? 'Scanning' : setup ? 'Touch Setup' : null;
  const route = intro ? { ...stack[0], page: intro, title: setup ? 'Controls' : intro } : stack[stack.length - 1];
  const { page } = route;
  const snake = page === 'Snake Board';
  const gameControls = useRef(null);
  const [steering, setSteering] = useState(false);
  useEffect(() => {
    if (intro || progress) return;
    let serial = 0;
    const close = listenForWidgetOpen(async (destination, trackId) => {
      const ticket = ++serial;
      if (destination === 'CARD') {
        const ok = await selectRecent(engine, trackId, () => ticket === serial && available(engine.catalog.byId.get(trackId))).catch(() => false);
        if (ticket !== serial) return;
        destination = ok ? 'NOW_PLAYING' : 'RECENT';
      }
      Keyboard.dismiss();
      setSeekMode(false);
      setAdjusting(false);
      setBackward(false);
      dispatch({ type: 'home' });
      if (destination === 'RECENT') dispatch({ type: 'open', frame: frame('Recently Played'), index: 0 });
      if (destination === 'NOW_PLAYING') dispatch({ type: 'open', frame: frame('Now Playing'), index: 3 });
    });
    return () => { serial++; close?.(); };
  }, [intro, progress, engine]);
  const history = useHistory(page, session.db, catalog, playback.historyRevision);
  const historyRows = history?.rows;
  const stats = page === 'Listening Stats';
  const info = page === 'Storage' || page === 'About' || page === 'Notice';
  const statsClock = useSyncExternalStore(stats ? engine.subscribeClock : idle, stats ? engine.getClock : noClock);
  const totals = engine.listening?.totals;
  const { id, listId, query, fromPlayer } = route;
  const showFolder = ['Scanning', 'Settings', 'Music', 'Home', 'Welcome'].includes(page);
  const folder = showFolder && musicFolder?.folder;
  const job = showFolder && musicFolder?.job;
  // Playback changes affect the marker, not the contents of browsing lists.
  const { current, order, shuffled, repeat } = playback;
  const menuPlayback = useMemo(() => ({ current, order, shuffled, repeat }),
    [current, order, shuffled, repeat]);
  const transport = page === 'Playback Options' || page === 'Sleep Timer' ? playback :
    ['Track', 'Playback', 'Queue', 'Playlists'].includes(page) ? menuPlayback : emptyPlayback;
  const scanLabel = page === 'Settings' ? scanProgress : null;
  const [widgets, setWidgets] = useState([]);
  useEffect(() => {
    if (page !== 'Widgets') return;
    const refresh = () => setWidgets(widgetRows());
    refresh();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => subscription.remove();
  }, [page]);
  const rows = useMemo(() => page === 'Widgets' ? widgets : menuRows({ page, id, listId, query, fromPlayer }, settings, catalog, transport,
    session.lists, statsClock ? totals : undefined, scanLabel, { folder, job, snake: session.snake, gameAudioAvailable, history: { rows: historyRows } }),
  [widgets, session.snake, page, id, listId, query, fromPlayer, settings, catalog, transport, session.lists, statsClock, totals, scanLabel, folder, job, historyRows]);
  const flow = page === 'Cover Flow' && albums.length > 0;
  const track = byId.get(playback.current);
  const lyrics = page === 'Lyrics' && !!track;
  const lyricAction = useRef(null);
  const now = page === 'Now Playing' && !!track;
  const ids = useMemo(() => (flow ? albums : rows).map(item => item.id), [flow, albums, rows]);
  const count = ids.length;
  const positions = useMemo(() => new Map(ids.map((key, i) => [key, i])), [ids]);
  const screenKey = stack.length + '-' + page + '-' + route.id;
  const entered = useRef(null);
  // Snapshot the current ID once per push/pop. Neither playback nor a catalog
  // refresh can reselect the track while the same screen stays open.
  useLayoutEffect(() => {
    if (entered.current === screenKey || history?.loading) return;
    entered.current = screenKey;
    const i = positions.get(current);
    const row = rows[i];
    if (history && !route.selected && !row && count) {
      dispatch({ type: 'select', index: 0, count, ids });
    } else if (row?.track && !row.action && !row.track.unavailable) {
      dispatch({ type: 'select', index: i, count, ids });
    }
  }, [screenKey, positions, current, rows, count, ids, history, route.selected]);
  const storedIndex = positions.get(route.selected) ?? -1;
  const index = storedIndex >= 0 ? storedIndex : Math.max(0, Math.min(count - 1, route.index));
  const gameSettings = page === 'Game Settings';
  const volumeKey = gameSettings ? 'gameVolume' : 'wheelVolume';
  const volumeMode = adjusting && rows[index]?.action === volumeKey && !rows[index].disabled;
  const finish = finishes[settings.theme];
  const retro = settings.theme === 'Retro';
  const { fontScale } = useWindowDimensions();
  const isHome = page === 'Home';
  const featured = useMemo(() => isHome && (albums.find(album => album.tracks.includes(track)) ?? albums[0]),
    [isHome, albums, track]);

  const tick = useCallback((clicks = 0, volume) => {
    if (clicks) playClick?.(clicks, volume);
    const time = Date.now();
    if (time - lastTick.current >= 45) {
      lastTick.current = time;
      if (settings.haptics) Haptics.selectionAsync().catch(() => {});
    }
  }, [playClick, settings.haptics]);

  const back = useCallback((home = false) => {
    Keyboard.dismiss();
    setAdjusting(false);
    setBackward(true);
    setSeekMode(false);
    dispatch({ type: home ? 'home' : 'back' });
  }, []);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (gameControls.current) { gameControls.current.key('back'); return true; }
      if (editorRef.current) { editorRef.current.back(); return true; }
      if (progress) { cancelImport(); return true; }
      if (lyricAction.current?.cancel()) return true;
      if (stack.length < 2) return false;
      back();
      return true;
    });
    return () => listener.remove();
  }, [stack.length, back, progress, cancelImport]);

  const actions = useLibraryActions(route, back, dispatch);
  function finishSetup(enabled) {
    dispatch({ type: 'reset' });
    configure({ touchSetup: false, touchscreen: enabled });
  }
  function open(destination, i = index) {
    Keyboard.dismiss();
    setAdjusting(false);
    setBackward(false);
    setSeekMode(false);
    dispatch({ type: 'open', frame: destination, index: i, selected: ids[i], viewport: menu.current?.snapshot() });
  }
  function openAlbum(i) {
    const album = albums[i];
    open(frame('Album', album.id, album.title), flow ? i : index);
  }
  function options(i) {
    const selected = now ? track : rows[i]?.track;
    if (selected) open({ ...frame('Track', selected.id, selected.title),
      fromPlayer: now, listId: page === 'Playlist' ? route.id : undefined }, i);
  }
  function toggleMode() {
    setSeekMode(value => !value);
  }
  function pickSong(row, i) {
    const order = rows.filter(item => item.track && !item.track.unavailable).map(item => item.id);
    engine.select(order, row.id, playback.shuffled, page.toLowerCase());
    open(frame('Now Playing'), i);
  }
  function activate(i) {
    if (progress) return;
    setAdjusting(false);
    tick();
    if (lyrics) return lyricAction.current?.select();
    if (now) return toggleMode();
    if (info) return back();
    if (page === 'Search' && songs.length && !count && route.query) return dispatch({ type: 'query', query: '' });
    if (flow) return openAlbum(i);
    if (!count && history) return;
    if (!count) return songs.length ? open(frame('Songs', null, 'All Songs')) : musicFolder.rescan();
    const row = rows[i];
    if (!row || row.disabled) return;
    if (row.destination) return open(row.destination, i);
    if (row.track && !row.action) return pickSong(row, i);
    if (page !== 'Welcome') dispatch({ type: 'select', index: i, count, ids });
    switch (row.action) {
      case 'back': return back();
      case 'snakeOption':
        configure({ [row.key]: row.title });
        return back();
      case 'widget': return configureWidget(row.widgetId);
      case 'widgetHelp': return Alert.alert('Home screen widgets', row.help);
      case 'trackActions':
        if (track) open(frame('Track', track.id, track.title), i);
        return;
      case 'enableTouch': return finishSetup(true);
      case 'wheelOnly': return finishSetup(false);
      case 'touchscreen': return configure({ touchscreen: !touchscreen });
      case 'searchInput': return searchInput.current?.focus();
      case 'clearSearch': return dispatch({ type: 'query', query: '' });
      case 'lyrics': return dispatch({ type: 'lyrics' });
      case 'options': return options(i);
      case 'chooseFolder': return musicFolder.select();
      case 'folderInfo': return musicFolder.details();
      case 'scanFolder': return musicFolder.rescan();
      case 'import': return importMusic();
      case 'rescan': return rescan();
      case 'skip':
        dispatch({ type: 'reset' });
        return configure({ welcomed: true });
      case 'theme': return configure({ theme: row.id });
      case 'gameSounds':
      case 'gameHaptics': return configure({ [row.action]: settings[row.action] === false });
      case 'gameVolume': return setAdjusting(!volumeMode);
      case 'wheelVolume': return setAdjusting(settings.wheelSound && !volumeMode);
      case 'sound': return configure({ wheelSound: !settings.wheelSound });
      case 'haptics': return configure({ haptics: !settings.haptics });
      case 'timer':
        engine.sleep.set(row.option);
        return back();
      case 'shuffle': return engine.shuffle();
      case 'repeat': return engine.repeat();
      case 'shuffleAll':
        engine.select(songs.map(song => song.id), null, true);
        open(frame('Now Playing'), i);
        break;
      default: return actions.run(row);
    }
  }
  function step(steps) {
    if (snake) return gameControls.current?.step(steps);
    if (progress) return;
    if (editorRef.current || infoRef.current) {
      const moved = (editorRef.current ?? infoRef.current).turn(steps);
      if (moved) tick(moved);
      return;
    }
    if (volumeMode) {
      const value = settings[volumeKey] ?? (gameSettings ? 45 : 100);
      const changes = adjustmentSteps(value, steps, 5, 0, 100);
      if (changes) {
        const next = wheelLevel(value + steps * 5);
        configure({ [volumeKey]: next });
        tick(changes, gameSettings ? undefined : next);
      }
      return;
    }
    if (now || lyrics) {
      const clock = engine.getClock();
      const tuning = lyrics ? lyricAction.current?.turn(steps) : null;
      if (typeof tuning === 'number') {
        if (tuning) tick(tuning);
        return;
      }
      const seek = lyrics || seekMode;
      const value = seek ? clock.position : engine.getState().volume;
      const unit = seek ? 5 : 0.05;
      const changes = adjustmentSteps(value, steps, unit, 0, seek ? clock.duration : 1);
      if (!changes) return;
      if (seek) engine.seek(value + steps * unit);
      else engine.volume(value + steps * unit);
      tick(changes);
    } else if (count) {
      if (page === 'Search') Keyboard.dismiss();
      const start = menu.current?.wheelStart() ?? index;
      const next = Math.max(0, Math.min(count - 1, start + steps));
      menu.current?.moveTo(next);
      if (next !== start) tick(Math.abs(next - start));
      dispatch({ type: 'select', index: next, count, ids, wheel: true });
    }
  }
  function keyPress(key) {
    // Only the wheel dispatches keys. Display taps share actions, never this sound.
    if (!snake || !steering) playClick?.(1);
    if (snake) return gameControls.current?.key(key);
    if (editorRef.current) {
      if (key === 'select') return editorRef.current.select();
      if (key === 'menu' || key === 'home') return editorRef.current.back();
      if (key === 'options') return;
    }
    if (key === 'menu' && lyrics && lyricAction.current?.cancel()) return;
    if (key === 'menu' && volumeMode) return setAdjusting(false);
    if (progress) {
      if (!progress.picking && ['menu', 'select', 'home'].includes(key)) cancelImport();
      return;
    }
    switch (key) {
      case 'home':
      case 'menu':
        if (preparing) return musicFolder.rescan();
        if (setup) return finishSetup(true);
        if (page === 'Welcome') return configure({ welcomed: true });
        if (stack.length > 1) tick();
        return back(key === 'home');
      case 'select': return activate(index);
      case 'options':
        if (lyrics) return lyricAction.current?.browse();
        if (now) return open(frame('Playback Options'));
        return options(index);
      case 'play': return engine.toggle();
      case 'previous': return engine.skip(-1);
      case 'next': return engine.skip(1);
    }
  }

  function contents(width, height) {
    const color = finish.ink;
    if (progress) return <View style={styles.centered}>
      <Text numberOfLines={2} style={{ color }}>{progress.picking ? 'Choose audio files…' : progress.name}</Text>
      {!progress.picking && <>
        <Text style={{ color }}>{progress.number} of {progress.total}</Text>
        <Pressable accessibilityRole="button" style={styles.retry} onPress={cancelImport}>
          <Text style={{ color }}>Stop after this file</Text>
        </Pressable>
      </>}
    </View>;
    if (lyrics) return <Lyrics key={track.id} track={track} db={session.db} engine={engine}
      finish={finish} reduced={reduced} actionRef={lyricAction} />;
    if (now) return <NowPlaying touchscreen={touchscreen} showLyrics={() => open(frame('Lyrics'))} engine={engine} playback={playback} track={track} finish={finish}
      retro={retro} width={width} height={height} seekMode={seekMode} onMode={toggleMode} options={() => options(index)} />;
    if (flow) return <CoverFlow albums={albums} index={index} openAlbum={openAlbum}
      changeIndex={i => { if (i !== index) tick(); dispatch({ type: 'select', index: i, count, ids }); }}
      width={width} finish={finish} retro={retro} reduced={reduced} />;
    if (info) return <LibraryInfo notice={page === 'Notice' ? require('../legal/THIRD_PARTY_NOTICES')[id] : null} actionRef={infoRef} reduced={reduced} storage={page === 'Storage'} catalog={catalog} finish={finish} done={() => back()} />;
    if (history && !count) return <View style={styles.centered}>
      <Text style={{ color, textAlign: 'center' }}>{history.loading ? 'Loading…' : history.error ?
        'Could not read history. Reopen to retry.' : page === 'Recently Played' ?
          'No recently played songs' : 'No most played songs yet'}</Text>
    </View>;
    if (!count && page !== 'Search') return <View style={styles.centered}>
      <Text style={{ color }}>{page === 'Now Playing' ? 'Nothing playing' : page === 'Queue' ? 'Queue is empty' :
        stats ? 'No listening time yet' : songs.length ? 'No songs here' : 'Your library is empty'}</Text>
      <Pressable accessibilityRole="button" onPress={() => activate(0)} style={styles.retry}>
        <Text style={[styles.action, { color }]}>{songs.length ? 'Browse Songs' : musicFolder?.job ? 'Stop Scan' :
          musicFolder?.folder ? 'Rescan Library' : 'Choose Music Folder'}</Text>
      </Pressable>
      {!songs.length && !musicFolder?.job && <Pressable accessibilityRole="button" onPress={importMusic} style={styles.retry}>
        <Text style={{ color }}>Import Music</Text>
      </Pressable>}
    </View>;
    return <>
      {page === 'Search' && <SearchBox inputRef={searchInput} query={route.query} finish={finish}
        update={query => dispatch({ type: 'query', query })} />}
      {page === 'Search' && !count && <View style={styles.centered}>
        <Text style={{ color }}>{songs.length ? 'No matching songs' : 'Your library is empty'}</Text>
        {!songs.length && <Pressable accessibilityRole="button" onPress={importMusic} style={styles.retry}>
          <Text style={{ color }}>Import Music</Text>
        </Pressable>}
      </View>}
      {page === 'Search' && !touchscreen && !!query && !rows.some(row => row.track) &&
        <Text style={[styles.welcome, { color }]}>No matching songs</Text>}
      {preparing && <Text style={[styles.welcome, { color }]}>{job.checked} checked · {job.added} added</Text>}
      {setup && <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
        style={{ maxHeight: '65%', flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 11, paddingVertical: 6 }}>
        <Text style={{ color, fontSize: 14, fontWeight: '700' }}>Would you like to enable touchscreen controls?</Text>
        <Text style={{ color: finish.muted, fontSize: 12, marginVertical: 4 }}>{index === 0
          ? 'Use both touchscreen controls and the click wheel.'
          : 'Navigate using the click wheel for an authentic iPod-inspired experience.'}</Text>
        <Text style={{ color: finish.muted, fontSize: 12 }}>You can change this anytime in Settings.</Text>
      </ScrollView>}
      {page === 'Confirm History' && <Text maxFontSizeMultiplier={1.35} style={[styles.welcome, { color }]}>
        {id === 'recent' ? 'Clear recent songs? Play counts will stay.' :
          id === 'counts' ? 'Reset play counts? Recent songs will stay.' :
            'Clear recent songs and play counts? Music and listening time will stay.'}
      </Text>}
      {stats && <Text style={[styles.welcome, { color }]}>
        Total listening · {formatTime([...totals.values()].reduce((sum, value) => sum + value, 0))}
      </Text>}
      {page === 'Welcome' && <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      style={{ maxHeight: '48%', flexGrow: 0 }}>
        <Text style={[styles.welcome, { color }]}>{folderHelp} Originals stay untouched.</Text>
      </ScrollView>}
      {!!count && <View style={styles.body}>
        <MenuList adjusting={volumeMode} setVolume={(value, persist) => configure({ [volumeKey]: value }, persist)}
          menuRef={menu} viewport={route.viewport} reveal={route.reveal} rows={rows} index={index} activate={activate} onOptions={options} current={playback.current} playing={playback.playing}
          finish={finish} reduced={reduced} compact={isHome} retro={retro} />
        {isHome && featured && width >= 250 * fontScale && height >= 175 * fontScale &&
          <HomeSleeve width={width} height={height} album={featured}
            onPress={() => openAlbum(albums.indexOf(featured))} finish={finish} retro={retro} />}
      </View>}
    </>;
  }

  function display(width, height) {
    if (snake) return <SnakeScreen store={session.snake} settings={settings} resume={id === 'resume'}
      music={engine.native && track && !track.unavailable && !playback.loading && !playback.error && !playback.ended
        ? (playback.playing ? 'Pause Music' : 'Resume Music') : null}
      toggleMusic={() => {
        const state = engine.getState();
        if (state.current === track?.id && state.current && state.playing === playback.playing &&
          !state.loading && !state.error && !state.ended) engine.toggle();
      }}
      controls={gameControls} onSteering={setSteering} tick={tick} exit={() => back()}
      {...{ width, height, finish, reduced, touchscreen }} />;
    if (actions.editor && !touchscreen) return <LibraryEditor {...actions} finish={finish} wheelRef={editorRef} reduced={reduced} />;
    const slide = backward ? FadeInLeft : FadeInRight;
    const status = playback.error ? '!' : playback.loading ? '…' : playback.playing ? '▶' : 'Ⅱ';
    return <>
      <LinearGradient colors={finish.header} style={[styles.header, { borderColor: finish.rule }]}>
        {stack.length > 1 && !progress && <Pressable onPress={() => back()} onLongPress={() => back(true)} accessibilityRole="button"
          accessibilityLabel="Back" style={styles.back}><Text style={{ fontSize: 23, color: finish.ink }}>‹</Text></Pressable>}
        <Text numberOfLines={1} accessibilityRole="header" style={[styles.heading, { color: finish.ink, flex: 1 }]}>
          {progress ? 'Import Music' : isHome ? 'Main Menu' : page === 'Confirm History' ? 'Confirm' :
            page === 'Playlist' ? actions.list?.name : route.title}
        </Text>
        {now && playback.sleep && !musicFolder?.job && <SleepIndicator timer={playback.sleep} compact color={finish.muted} />}
        {track && <Text style={{ color: finish.ink }}>{status}</Text>}
        {!preparing && musicFolder?.job && <Pressable accessibilityRole="button" accessibilityLabel="Stop folder scan"
          onPress={musicFolder.rescan} style={styles.retry}>
          <Text style={[styles.counter, { color: finish.ink }]}>Stop · {musicFolder.job.checked}</Text>
        </Pressable>}
        {!musicFolder?.job && !progress && count > 0 && <Text style={[styles.counter, { color: finish.muted }]}>{index + 1} / {count}</Text>}
      </LinearGradient>
      <Animated.View key={screenKey} style={styles.content}
        entering={reduced ? undefined : slide.duration(160).withInitialValues({
          opacity: 0.6, transform: [{ translateX: backward ? -12 : 12 }],
        })}>
        {contents(width, height)}
      </Animated.View>
    </>;
  }
  return <>
    {actions.editor && touchscreen && <LibraryEditor {...actions} finish={finish} />}
    <DeviceShell touchscreen={touchscreen} finish={finish} renderScreen={display}
      renderWheel={diameter => <ClickWheel key={snake && steering ? 'directions' : 'wheel'} diameter={diameter} finish={finish} steering={snake && steering} onStep={step} onKey={keyPress}
        centerLabel={snake ? (steering ? 'Pause Snake' : 'Start or select') : actions.editor ? 'Select editor item' : volumeMode ? (gameSettings ? 'Finish game volume' : 'Finish wheel volume') : lyrics ? 'Lyrics timing or retry' : progress ? 'Stop import' : now ? (seekMode ? 'Switch to volume' : 'Switch to seek') :
          info ? 'Done' : flow ? 'Open album' : undefined}
        canSelect={!progress?.picking} holdLabel={now ? 'Playback Options' : lyrics ? 'Browse lyrics' : undefined}
        canHold={!actions.editor && (now || lyrics || !!rows[index]?.track)} hasQueue={!!track && !progress} />} />
  </>;
}

const styles = StyleSheet.create({
  header: { minHeight: 34, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, borderBottomWidth: 1 },
  heading: { fontSize: 17, fontWeight: '700', letterSpacing: -0.4 },
  counter: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'], marginLeft: 8 },
  back: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10 },
  content: { flex: 1, overflow: 'hidden' }, body: { flex: 1, flexDirection: 'row' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, gap: 4 },
  retry: { minHeight: 44, justifyContent: 'center' },
  action: { fontSize: 15, fontWeight: '700' },
  welcome: { fontSize: 14, margin: 10 },
});
