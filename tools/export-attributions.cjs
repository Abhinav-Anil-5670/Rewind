// Run from the project root. Keep historical attachments outside app uploads.
const fs = require('node:fs');
const path = require('node:path');
const notices = require('../src/legal/THIRD_PARTY_NOTICES');
const output = '.expo/attributions';
fs.mkdirSync(output, { recursive: true });

const current = require('../package.json').version;
const supplement = ['Rewind Android · v' + current, 'Third-party notices',
  'Original terms apply to each component. Includes precautionary upstream notices.',
  ...Object.entries(notices).map(([title, body]) => title + '\n' + body)];
fs.writeFileSync(path.join(output, 'Rewind-v' + current + '-NOTICES.txt'), supplement.join('\n\n') + '\n');

const versions = {
  'v1.0.0': ['58.1.3', '58.1.25', '58.2.2', '58.0.19', '0.13.0'],
  'v1.1.0': ['58.1.4', '58.1.26', '58.2.3', '58.0.19', '0.13.3'],
  'v1.2.1': ['58.1.4', '58.1.26', '58.2.3', '58.0.19', '0.13.3'],
  'v1.2.0': ['58.1.4', '58.1.26', '58.2.3', '58.0.19', '0.13.3'],
};
const names = ['expo', '@expo/cli', 'expo-modules-core', 'expo-sqlite', 'react-native-worklets'];
for (const [version, pins] of Object.entries(versions)) {
  const lines = ['Rewind Android · ' + version, 'PROVISIONAL — not verified for distribution',
    'Based on the corresponding public lockfile. Includes precautionary notices for components that may vary by build. Original upstream terms apply.',
    names.map((name, i) => name + '@' + pins[i]).join('\n')];
  for (const [title, body] of Object.entries(notices)) {
    // Only the current build has an observed classpath and shared library list.
    if (title === 'Android runtime inventory') continue;
    if (title === 'Android native libraries') {
      lines.push(body.split('\n')[0]);
      continue;
    }
    const text = (title + '\n' + body)
      .replaceAll('expo@58.1.5', 'expo@' + pins[0])
      .replaceAll('@expo/cli@58.1.27', '@expo/cli@' + pins[1])
      .replaceAll('expo-modules-core@58.2.4', 'expo-modules-core@' + pins[2])
      .replaceAll('expo-sqlite@58.0.20', 'expo-sqlite@' + pins[3])
      .replaceAll('expo.modules.sqlite:58.0.20', 'expo.modules.sqlite:' + pins[3])
      .replaceAll('react-native-worklets@0.13.3', 'react-native-worklets@' + pins[4]);
    lines.push(text);
  }
  fs.writeFileSync(path.join(output, 'Rewind-' + version + '-NOTICES.txt'), lines.join('\n\n') + '\n');
}
