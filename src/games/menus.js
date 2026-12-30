import { movementStyle, styles } from './motion';
import { difficulties, modes, scoreKey, snakeOptions } from './snake';

export const instructions = [
  ['Center', 'Start, pause or resume'],
  ['Directional wheel', 'MENU up · Play/Pause down'],
  ['Previous / Next', 'Move left / right'],
  ['Slide around the ring', 'Enter a quadrant to steer'],
  ['Swipe the display', 'When touchscreen is enabled'],
  ['Hold MENU', 'Open the pause menu'],
  ['Pause / Resume Music', 'In pause menu with a song'],
  ['Smooth', 'Glide between cells'],
  ['Classic Grid', 'Move one cell at a time'],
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
      { ...link('Movement Style'), detail: movementStyle(settings.movementStyle) },
      link('High Scores'), link('How to Play'),
    ];
    case 'Movement Style': return styles.map(title => ({
      id: title, title, action: 'snakeOption', key: 'movementStyle', checked: movementStyle(settings.movementStyle) === title,
    }));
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
