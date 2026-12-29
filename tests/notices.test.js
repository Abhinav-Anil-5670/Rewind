import { menuRows } from '../src/navigation/menu';
import notices from '../src/legal/THIRD_PARTY_NOTICES';

test('Settings links every bundled notice to readable offline text', () => {
  const menu = page => menuRows({ page }, {}, {}, {});
  const route = menu('Settings').find(row => row.title === 'Third-party notices').destination;
  const entries = menu(route.page);
  expect(entries.map(row => row.id)).toEqual(Object.keys(notices));
  for (const row of entries) {
    expect(row.destination.page).toBe('Notice');
    expect(notices[row.destination.id].trim().length).toBeGreaterThan(60);
  }
  const body = Object.values(notices).join('\n');
  expect(body).toContain('androidx.media3:media3-exoplayer:1.9.1');
  expect(body).toContain('libhermesvm.so');
  expect(body).toContain('Apache Commons Codec');
  expect(body).not.toMatch(/\/Users\/|[A-Z]:\\\\Users\\\\|BEGIN PRIVATE KEY/);
});

test('native attributions retain pinned codec, runtime and suffix data sources', () => {
  expect(notices['Hermes · numeric conversion']).toContain('Lucent Technologies');
  expect(notices['Hermes · Regex']).toContain('libc++ License');
  expect(notices['libpng 1.6.37 · Fresco']).toContain('v1.6.37/LICENSE');
  expect(notices['okhttp NOTICE']).toContain('parent-4.12.0/okhttp/src/test/resources/');
  expect(notices['Mozilla Public License 2.0']).toContain('3.2. Distribution of Executable Form');
  expect(notices['Android native libraries'].match(/^lib.+\.so$/gm)).toHaveLength(23);
});
