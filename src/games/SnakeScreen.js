import { glides } from './motion';
import { directions } from '../gestures/directions';
import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import MenuList from '../components/MenuList';
import SnakeBoard from './SnakeBoard';
import { instructions } from './menus';
import { createRound } from './round';
import { prepareFeedback } from './feedback';

const choices = (...titles) => titles.map(title => ({ id: title, title, action: title }));
const paused = choices('Resume', 'Restart', 'How to Play', 'Exit Game');
const confirm = choices('Cancel', 'Restart');
const replace = choices('Cancel', 'New Game');
const result = choices('Play Again', 'Exit');

export default function SnakeScreen({ store, settings, resume, controls, onSteering, tick, exit, music, toggleMusic,
  width, height, finish, reduced, touchscreen }) {
  const [round] = useState(() => createRound(store, settings, resume));
  const [game, setGame] = useState(round.game);
  const [panel, setPanel] = useState(!resume && store.session ? 'replace' : null);
  const [index, setIndex] = useState(0);
  const menu = useRef(null);
  const focused = useRef(true);
  const playing = game.phase === 'playing';
  const ended = game.phase === 'over' || game.phase === 'victory';
  const pauseRows = music ? [...paused, ...choices(music)] : paused;
  const rows = panel === 'help' ? instructions : panel === 'replace' ? replace :
    panel === 'restart' ? confirm : ended ? result : pauseRows;
  const board = !panel && (playing || game.phase === 'ready');

  useLayoutEffect(() => {
    const detach = round.attach(setGame, prepareFeedback(settings));
    const pause = () => {
      focused.current = false;
      round.pause();
    };
    const focus = () => { focused.current = true; };
    const events = [AppState.addEventListener('change', state => state === 'active' ? focus() : pause())];
    if (Platform.OS === 'android') {
      events.push(AppState.addEventListener('blur', pause), AppState.addEventListener('focus', focus));
    }
    return () => {
      events.forEach(event => event.remove());
      detach();
    };
  }, [round, settings]);
  useLayoutEffect(() => {
    onSteering(playing);
    return () => onSteering(false);
  }, [onSteering, playing]);

  function show(next) {
    setPanel(next);
    setIndex(0);
  }
  function start() {
    if (focused.current && (!AppState.currentState || AppState.currentState === 'active')) round.start();
  }
  function back() {
    if (round.game.phase === 'playing') return round.pause();
    if (panel === 'help' || panel === 'restart') return show(null);
    exit();
  }
  function activate(i) {
    tick();
    const choice = rows[i]?.action;
    if (choice === 'Resume') {
      setIndex(0);
      return start();
    }
    if (music && choice === music) return toggleMusic();
    if (choice === 'How to Play') return show('help');
    if (choice === 'Restart' && !panel) return show('restart');
    if (choice === 'Restart' || choice === 'Play Again' || choice === 'New Game') {
      show(null);
      round.restart();
      return;
    }
    back();
  }
  useImperativeHandle(controls, () => ({
    key(key) {
      if (round.game.phase === 'playing') {
        if (Object.hasOwn(directions, key)) return round.turn(directions[key]);
        return round.pause();
      }
      if (key === 'menu' || key === 'home' || key === 'back') return back();
      if (key === 'select') {
        if (board) return start();
        return activate(index);
      }
    },
    step(steps) {
      if (!board) {
        const from = menu.current?.wheelStart() ?? index;
        const next = Math.min(rows.length - 1, Math.max(0, from + steps));
        if (next !== from) tick(Math.abs(next - from));
        menu.current?.moveTo(next);
        setIndex(next);
      }
    },
  }));

  if (board) return <SnakeBoard {...{ game, width, height, touchscreen }} best={round.best}
    smooth={glides(settings.movementStyle, reduced)} lcd={finish.lcd} turn={round.turn} pause={round.pause} />;

  const title = panel === 'help' ? 'How to Play' : panel === 'replace' ? 'Replace saved game?' :
    panel === 'restart' ? 'Restart game?' : !ended ? 'Paused' : game.phase === 'victory' ? 'Victory' : 'Game Over';
  return <>
    <LinearGradient colors={finish.header} style={[styles.header, { borderColor: finish.rule }]}>
      <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
        <Text style={{ fontSize: 23, color: finish.ink }}>‹</Text>
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={[styles.title, { color: finish.ink }]}>{title}</Text>
    </LinearGradient>
    {!panel && <View style={[styles.summary, { backgroundColor: finish.lcd.paper }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.25} style={[styles.score, { color: finish.lcd.ink }]}>
        Score {game.score}   ·   Best {round.best}
      </Text>
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.25} style={[styles.detail, { color: finish.lcd.ink }]}>
        {ended && round.record ? '★ New high score' : game.mode + ' · ' + game.difficulty}
      </Text>
    </View>}
    <MenuList key={panel ?? game.phase} menuRef={menu} rows={rows} index={Math.min(index, rows.length - 1)} reveal={index}
      finish={finish} reduced={reduced} retro={settings.theme === 'Retro'} activate={activate} />
  </>;
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  back: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '700', fontSize: 17, flex: 1 },
  summary: { alignItems: 'center', padding: 7 },
  score: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  detail: { fontWeight: '600', fontSize: 13 },
});
