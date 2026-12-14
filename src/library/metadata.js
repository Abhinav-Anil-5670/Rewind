// Container-independent values. Keep candidates separate from the browsing catalog.
export const ART_LIMIT = 8 * 1024 * 1024;
export const TEXT_LIMIT = 256 * 1024;
export const ascii = (data, start, length) => String.fromCharCode(...data.subarray(start, start + length));
export const u32 = (data, at, little = false) =>
  new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(at, little);

export function decode(bytes, encoding = 3, little = false) {
  if (encoding === 3) return new TextDecoder().decode(bytes).replace(/^\uFEFF/, '');
  if (encoding > 3) return '';
  let result = '';
  if (encoding === 0) {
    for (let i = 0; i < bytes.length; i += 1024) result += ascii(bytes, i, 1024);
  } else {
    if (encoding === 2 || bytes[0] === 254) little = false;
    else if (bytes[0] === 255) little = true;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const code = view.getUint16(i, little);
      if (code !== 0xfeff) result += String.fromCharCode(code);
    }
  }
  return result;
}

// Validate the encoded image itself. FLAC's optional dimension fields may be zero.
function imageType(data) {
  const valid = (w, h) => w > 0 && h > 0 && w <= 8192 && h <= 8192 && w * h <= 24000000;
  if (data.length < 32 || data.length > ART_LIMIT) return null;
  if (ascii(data, 0, 4) === 'RIFF' && ascii(data, 8, 4) === 'WEBP' &&
      u32(data, 4, true) + 8 === data.length && u32(data, 16, true) <= data.length - 20) {
    const codec = ascii(data, 12, 4);
    if (codec === 'VP8 ' && ascii(data, 23, 3) === '\x9d\x01*' &&
        valid(u32(data, 26, true) & 16383, (u32(data, 26, true) >>> 16) & 16383)) return 'webp';
    const dimensions = u32(data, 21, true);
    if (codec === 'VP8L' && data[20] === 47 &&
        valid((dimensions & 16383) + 1, ((dimensions >>> 14) & 16383) + 1)) return 'webp';
  }
  if (u32(data, 0) === 0x89504e47 && u32(data, 4) === 0x0d0a1a0a &&
    ascii(data, 12, 4) === 'IHDR' && ascii(data, data.length - 8, 4) === 'IEND' &&
    valid(u32(data, 16), u32(data, 20))) return 'png';
  if (data[0] !== 255 || data[1] !== 216 || data[data.length - 2] !== 255 || data[data.length - 1] !== 217) return null;
  const word = i => data[i] * 256 + data[i + 1];
  let i = 2;
  for (let count = 0; count < 512 && i + 9 < data.length && data[i++] === 255; count++) {
    while (data[i] === 255) i++;
    const code = data[i++];
    const length = word(i);
    if (length < 2 || i + length > data.length) break;
    if (code >= 192 && code <= 195 && length >= 8 && valid(word(i + 5), word(i + 3))) return 'jpg';
    i += length;
  }
  return null;
}

export function accumulator() {
  const values = new Map();
  const lyrics = [];
  const warnings = new Set();
  let art;
  let textSize = 0;
  let lyricSize = 0;
  const warn = reason => warnings.add(reason);
  function candidate(item) {
    const size = item.entries ? JSON.stringify(item.entries).length : item.text.length;
    if (!size || lyrics.length >= 8 || lyricSize + size > TEXT_LIMIT) return warn('Invalid or oversized lyrics');
    lyricSize += size;
    lyrics.push(item);
  }
  function textLyrics(source, value, info = {}) {
    const text = value.replace(/\0/g, '').replace(/\r\n?/g, '\n').trim();
    if (!text) return;
    const timed = /\[\d{1,4}:[0-5]\d(?:[.:]\d{1,3})?\]/.test(text);
    candidate({ source, kind: timed ? 'lrc' : 'plain', text, ...info });
  }
  function put(name, text) {
    const key = name.toUpperCase().replace(/[ _-]/g, '');
    if (['LYRICS', 'UNSYNCEDLYRICS', 'UNSYNCHRONIZEDLYRICS', 'SYNCEDLYRICS', 'SYNCHRONIZEDLYRICS',
      'LYRIC', 'USLT', 'LRC'].includes(key)) return textLyrics(name, text);
    // Custom comment names vary by tagger. Require a timestamp at a line boundary.
    if (/(?:^|[\r\n])[ \t]*\[\d{1,4}:[0-5]\d(?:[.:]\d{1,3})?\]/.test(text)) textLyrics(name, text);
    if (!/^[A-Z0-9]{1,40}$/.test(key)) return;
    for (const part of text.split('\0', 32)) {
      const value = part.trim().slice(0, 512);
      if (!value || textSize + value.length > 32768) continue;
      const items = values.get(key) ?? [];
      if (items.length >= 32 || items.includes(value)) continue;
      textSize += value.length;
      items.push(value);
      values.set(key, items);
    }
  }
  function picture(type, bytes) {
    if (art && (art.type === 3 || type !== 3)) return;
    // Some taggers pad the encoded image inside the frame itself.
    let end = bytes.length;
    while (end && bytes[end - 1] === 0 && end > bytes.length - 4096) end--;
    if (end < bytes.length && (bytes[0] === 255 || bytes[0] === 137)) bytes = bytes.subarray(0, end);
    const ext = imageType(bytes);
    if (ext) art = { type, bytes, ext };
    else warn('Invalid or unsupported picture');
  }
  return { values, warn, put, picture, textLyrics, candidate, lyrics, warnings, get art() { return art; } };
}

function positive(s) {
  return /^\d{1,6}$/.test(s?.trim()) && +s > 0 ? +s : null;
}

function releaseDate(one) {
  for (const key of ['RELEASEDATE', 'TDRL', 'DATE', 'TDRC', 'YEAR', 'TYER', 'ORIGINALDATE']) {
    let date = one(key);
    if (!date) continue;
    const dayMonth = one('TDAT');
    if (key === 'TYER' && /^\d{4}$/.test(dayMonth)) {
      date += '-' + dayMonth.slice(2) + '-' + dayMonth.slice(0, 2);
    }
    const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(?:T\d{2}(?::\d{2}){0,2}Z?)?$/.exec(date);
    if (!match || !+match[1]) continue;
    const [, year, month = '01', day = '01'] = match;
    const last = new Date(Date.UTC(+year, +month, 0)).getUTCDate();
    if (+month >= 1 && +month <= 12 && +day >= 1 && +day <= last) return date;
  }
  return null;
}

export function normalized(tags, seconds) {
  const get = (...keys) => keys.map(k => tags.values.get(k)).find(Boolean) ?? [];
  const one = (...keys) => get(...keys)[0] ?? null;
  const split = (...keys) => [...new Set(get(...keys).flatMap(s => s.split(';')).map(s => s.trim()).filter(Boolean))];
  const artists = split('ARTIST', 'TPE1', 'ARTISTS');
  const albumArtists = split('ALBUMARTIST', 'TPE2', 'ALBUMARTISTS');
  const date = releaseDate(one);
  const [disc, discs] = (one('DISCNUMBER', 'TPOS', 'DISC') ?? '').split('/');
  const [track, tracks] = (one('TRACKNUMBER', 'TRCK', 'TRACK') ?? '').split('/');
  const ms = Number(one('TLEN'));
  const duration = seconds || (ms > 0 && Number.isFinite(ms) ? ms / 1000 : null);
  return {
    title: one('TITLE', 'TIT2'), artist: artists.join('; ') || null, artists,
    album: one('ALBUM', 'TALB'), albumArtist: albumArtists.join('; ') || null, albumArtists,
    date, year: date ? Number(date.slice(0, 4)) : null,
    genre: get('GENRE', 'TCON').join('; ') || null,
    discNumber: positive(disc), discTotal: positive(discs) ?? positive(one('DISCTOTAL', 'TOTALDISCS')),
    trackNumber: positive(track), trackTotal: positive(tracks) ?? positive(one('TRACKTOTAL', 'TOTALTRACKS')),
    duration, raw: Object.fromEntries(tags.values),
  };
}

export function defaults(name) {
  return { title: name.replace(/\.[^.]+$/, '') || 'Untitled', artist: 'Unknown Artist',
    album: 'Unknown Album', genre: 'Unknown Genre', trackNumber: null };
}
