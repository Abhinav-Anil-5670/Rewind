import { Buffer } from 'node:buffer';
import { extractMetadata } from '../src/library/tags';
import { id3Length } from '../src/library/id3';
import { ART_LIMIT } from '../src/library/metadata';
import { apic, bytes, flac, mp3, number, png } from './metadataFixtures';

function inspect(data, reads = []) {
  return extractMetadata({
    offset: 0,
    readBytes(n) {
      reads.push(n);
      return new Uint8Array(data.subarray(this.offset, this.offset + n));
    },
  }, data.length);
}

test.each([3, 4])('ID3v2.%i reads Unicode, repeated values, dates, totals, APIC and LRC inside USLT', async version => {
  const song = mp3(version, [
    ['TIT2', bytes(1, 255, 254, Buffer.from('Café 風', 'utf16le'))],
    ['TPE1', bytes(3, ' Ana; 李', 0, 'Ana')], ['TPE1', bytes(0, 'Zo', 235)],
    ['TPE2', bytes(3, 'Various')], ['TALB', bytes(2, 0, 65)], ['TRCK', bytes(0, '02/11')],
    ['TPOS', bytes(0, '1/2')], ['TCON', bytes(3, 'Jazz')], ['TDRC', bytes(3, '2024-08-01')],
    ['TLEN', bytes(0, '123000')], ['APIC', apic],
    ['USLT', bytes(3, 'eng', 0, '[00:02.40]Test', Buffer.alloc(200))],
  ]);
  expect(id3Length(song)).toBe(song.length - 834);
  const result = await inspect(song);
  expect(result.fields).toMatchObject({ title: 'Café 風', album: 'A', artists: ['Ana', '李', 'Zoë'],
    albumArtist: 'Various', genre: 'Jazz', trackNumber: 2, trackTotal: 11, discNumber: 1,
    discTotal: 2, duration: 123, year: 2024, date: '2024-08-01' });
  expect(result.art.bytes).toEqual(new Uint8Array(png));
  expect(result.lyrics).toMatchObject([{ source: 'USLT', kind: 'lrc', text: '[00:02.40]Test' }]);
});

test('SYLT keeps milliseconds, converts MPEG frames and retains plain text independently', async () => {
  const song = mp3(4, [
    ['SYLT', bytes(3, 'eng', 2, 1, 0, 'One', 0, number(500), ' Two', 0, number(1250))],
    ['SYLT', bytes(3, 'eng', 1, 1, 0, 'Count', 0, number(10))],
    ['TXXX', bytes(3, 'UNSYNCEDLYRICS', 0, 'Plain text')],
  ]);
  const { lyrics } = await inspect(song);
  expect(lyrics).toMatchObject([
    { kind: 'sylt', entries: [{ timeMs: 500 }, { timeMs: 1250 }] },
    { kind: 'sylt', entries: [{ timeMs: 261 }] }, { kind: 'plain', text: 'Plain text' },
  ]);
});

test('FLAC skips through picture to repeated case-insensitive comments and derives duration from samples', async () => {
  const result = await inspect(flac(['TITLE=Rain', 'artist=One', 'ARTIST=Two', 'album artist=Both',
    'ALBUM=雲', 'DATE=2025', 'GENRE=Folk', 'TRACKNUMBER=1', 'TOTALTRACKS=5',
    'DISCNUMBER=2/4', 'LYRICS=[00:01.02]Example', 'LABEL=Test']));
  expect(result.fields).toMatchObject({ duration: 123, album: '雲', albumArtist: 'Both', artist: 'One; Two',
    trackNumber: 1, trackTotal: 5, discNumber: 2, discTotal: 4, raw: { LABEL: ['Test'] } });
  expect(result.art.ext).toBe('png');
  expect(result.lyrics[0].kind).toBe('lrc');
});

test('oversized ID3 image is skipped by offset, later text remains readable', async () => {
  const reads = [];
  const data = mp3(4, [['APIC', Buffer.alloc(ART_LIMIT + 2048)], ['TIT2', bytes(3, 'After')]]);
  const result = await inspect(data, reads);
  expect(result.fields.title).toBe('After');
  expect(result.warnings).toContain('Oversized APIC');
  expect(Math.max(...reads)).toBeLessThanOrEqual(8192);
});

test('malformed image, invalid numbers and missing tags degrade independently', async () => {
  const result = await inspect(flac(['TRACKNUMBER=-2', 'TITLE=Valid'], bytes(255, 216, 255)));
  expect(result.art).toBeUndefined();
  expect(result.warnings.length).toBeGreaterThan(0);
  expect(result.fields).toMatchObject({ title: 'Valid', artist: null, trackNumber: null });
  expect(await inspect(Buffer.alloc(12))).toEqual({});
  const bad = mp3(4, [['TIT2', bytes(3, 'Good')], ['APIC', bytes(0, 'missing delimiter')]]);
  expect((await inspect(bad)).fields.title).toBe('Good');
});

test('unsynchronisation and v2.4 data length indicators do not hide text', async () => {
  const result = await inspect(mp3(4, [['TIT2', bytes(number(4, true), 0, 65, 255, 0, 225), 3]]));
  expect(result.fields.title).toBe('Aÿá');
  const old = mp3(3, [['TIT2', bytes(0, 65, 255, 0, 225)]], 128);
  old[17]--;
  expect((await inspect(old)).fields.title).toBe('Aÿá');
});

test('ID3v2.3 date pair, UTF-16 lyrics and the front cover win over a back cover', async () => {
  const song = mp3(3, [
    ['TYER', bytes(0, '2024')], ['TDAT', bytes(0, '2902')],
    ['APIC', bytes(0, 'image/png', 0, 4, 0, png)], ['APIC', apic],
    ['USLT', bytes(1, 'eng', 255, 254, 0, 0, Buffer.from('[00:04.5]夜', 'utf16le'))],
  ]);
  const result = await inspect(song);
  expect(result.fields.date).toBe('2024-02-29');
  expect(result.art.type).toBe(3);
  expect(result.lyrics[0]).toMatchObject({ kind: 'lrc', text: '[00:04.5]夜' });
  expect((await inspect(flac(['DATE=2025-02-29']))).fields.date).toBeNull();
});

test('Xing frame count and encoder padding supply seconds without a playback session', async () => {
  const song = mp3(4, []);
  const header = id3Length(song) + 36;
  bytes('Info', number(1), number(100), 'Lavc', Buffer.alloc(17), 36, 0, 0).copy(song, header);
  expect((await inspect(song)).fields.duration).toBeCloseTo((100 * 1152 - 576) / 44100);
});

test('corrupt FLAC comment lengths do not destroy STREAMINFO or an earlier picture', async () => {
  const data = flac(['TITLE=short']);
  data.writeUInt32LE(0xffffffff, data.indexOf('TITLE=') - 4);
  const result = await inspect(data);
  expect(result.fields).toMatchObject({ title: null, duration: 123 });
  expect(result.art.ext).toBe('png');
  expect(result.warnings).toContain('Unreadable FLAC metadata block');
});

test('timestamps in a nonstandard FLAC comment are captured without treating plain comments as lyrics', async () => {
  const result = await inspect(flac(['COMMENT=No timing', 'CUSTOM WORDS=[00:02.07]Example']));
  expect(result.lyrics).toEqual([{ source: 'CUSTOM WORDS', kind: 'lrc', text: '[00:02.07]Example' }]);
});

test('legacy ID3v2.2 PIC and title survive provider short reads', async () => {
  const pic = bytes(0, 'JPG', 3, 0, png);
  const frames = bytes('TT2', 0, 0, 3, 0, 'Hi', 'PIC', number(pic.length).subarray(1), pic);
  const song = bytes('ID3', 2, 0, 0, number(frames.length, true), frames, mp3(3, []).subarray(10));
  const result = await extractMetadata({
    readBytes(n) { return song.subarray(this.offset, this.offset + Math.min(n, 31)); },
  }, song.length);
  expect(result.art).toMatchObject({ type: 3, ext: 'png' });
  expect(result.fields.title).toBe('Hi');
});

test('APIC with missing MIME, extended header, grouping and padding', async () => {
  const song = mp3(4, [['APIC', bytes(1, 0, 0, 3, 0, png, 0, 0), 64]]);
  const size = id3Length(song) - 10;
  const extended = bytes('ID3', 4, 0, 64, number(size + 6, true), number(6, true), 1, 0, song.subarray(10));
  expect((await inspect(extended)).art.bytes.length).toBe(png.length);
});

test('base64 Vorbis artwork supports legacy fields and front pictures above the text limit', async () => {
  const block = bytes(number(3), number(0), number(220000), Buffer.alloc(220000), Buffer.alloc(16), number(png.length), png);
  const legacy = 'coverart=' + png.toString('base64');
  const corrupt = bytes(1, 2);
  expect((await inspect(flac([legacy], corrupt))).art.ext).toBe('png');
  const song = flac(['METADATA_BLOCK_PICTURE=!', legacy,
    'METADATA_BLOCK_PICTURE=' + block.toString('base64'), 'TITLE=After'], corrupt);
  const result = await inspect(song);
  expect(result.art).toMatchObject({ type: 3, ext: 'png' });
  expect(result.fields.title).toBe('After');
});

test('M4A skips mdat and finds valid covr data after a broken candidate', async () => {
  const atom = (name, data) => bytes(number(data.length + 8), name, data);
  const cover = atom('covr', bytes(atom('data', Buffer.alloc(10)), atom('data', bytes(Buffer.alloc(8), png))));
  const movie = atom('moov', atom('udta', atom('meta', bytes(number(0), atom('ilst', cover)))));
  const data = bytes(atom('ftyp', bytes('M4A ', number(0))), atom('mdat', Buffer.alloc(90000)), movie);
  const reads = [];
  expect((await inspect(data, reads)).art.ext).toBe('png');
  expect(Math.max(...reads)).toBeLessThanOrEqual(8192);
  expect((await inspect(data.subarray(0, -4))).art).toBeUndefined();
});

test('padded JPEG and static lossless WebP are identified from bytes', async () => {
  const jpeg = bytes(255, 216, 255, 255, 192, 0, 8, 8, 0, 1, 0, 1, 1, Buffer.alloc(20), 255, 217, 0);
  expect((await inspect(flac([], jpeg))).art.ext).toBe('jpg');
  const webp = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
  expect((await inspect(flac([], webp))).art.ext).toBe('webp');
});
