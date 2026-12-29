import { difficulties, modes, scoreKey, snakeOptions } from './snake';

export const instructions = [
  ['Center', 'Start, pause or resume'],
  ['Turn left', 'Previous or turn wheel anticlockwise'],
  ['Turn right', 'Next or turn wheel clockwise'],
  ['Lift after each turn', 'Queue up to two turns'],
  ['Swipe to steer', 'With touchscreen enabled'],
  ['MENU', 'Pause or go back'],
  ['Play / Pause', 'Control your music'],
  ['Eat the fruit', '+10 points · Faster every five'],
  ['Avoid your tail', 'Classic walls end the game'],
  ['Wrap mode', 'Cross edges to the other side'],
].map(([title, subtitle]) => ({ title, subtitle, id: title, action: 'back' }));

export function snakeRows(page, settings, store, link) {
  const options = snakeOptions(settings);
  switch (page) {
    case 'Snake': return [
      link('Snake Board', 'new', 'New Game'),
      ...(store?.session ? [{ ...link('Snake Board', 'resume', 'Resume Game'), detail: String(store.session.score) }] : []),
      { ...link('Difficulty'), detail: options.difficulty },
      { ...link('Game Mode'), detail: options.mode },
      link('High Scores'), link('How to Play'),
    ];
    case 'Difficulty':
    case 'Game Mode': {
      const key = page === 'Difficulty' ? 'difficulty' : 'mode';
      return (key === 'difficulty' ? difficulties : modes).map(title =>
        ({ id: title, title, action: 'snakeOption', key, checked: options[key] === title }));
    }
    case 'High Scores': return modes.flatMap(mode => difficulties.map(difficulty => {
      const id = scoreKey({ difficulty, mode });
      return { id, title: mode + ' · ' + difficulty, detail: String(store?.scores[id] ?? 0), action: 'back' };
    }));
    case 'How to Play': return instructions;
    default: return [];
  }
}
