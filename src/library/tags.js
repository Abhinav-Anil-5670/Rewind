import { readMp4Cover } from './mp4.js';
import { accumulator, ascii, normalized, u32 } from './metadata.js';
import { id3Length, readId3 } from './id3.js';
import { readFlac } from './flac.js';

const rates = [[0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]];

function mpegFrame(data, i, fileSize) {
  const b = data[i + 1];
  const c = data[i + 2];
  if (data[i] !== 255 || (b & 0xe6) !== 0xe2 || (b & 24) === 8) return;
  const version = (b >> 3) & 3;
  const v1 = version === 3;
  const bitrate = rates[v1 ? 1 : 0][c >> 4];
  const rate = [44100, 48000, 32000][(c >> 2) & 3] / [4, 0, 2, 1][version];
  if (!bitrate || !rate) return;
  const length = Math.floor((v1 ? 144000 : 72000) * bitrate / rate) + ((c >> 1) & 1);
  const next = i + length;
  if (next !== fileSize && (data[next] !== 255 || (data[next + 1] & 254) !== (b & 254))) return;
  const mono = (data[i + 3] >> 6) === 3;
  const side = v1 ? (mono ? 17 : 32) : (mono ? 9 : 17);
  const frameSeconds = (v1 ? 1152 : 576) / rate;
  return { frameSeconds, bitrate, rate, side, length };
}

// Validate framing before handing the complete file to the platform decoder.
export function audioFormat(data, fileSize) {
  if (data.length < 12) return null;
  if (ascii(data, 0, 4) === 'RIFF' && ascii(data, 8, 4) === 'WAVE' && fileSize > 44) return 'wav';
  if (ascii(data, 0, 4) === 'fLaC' && fileSize > 42) return 'flac';
  if (ascii(data, 4, 4) === 'ftyp' && fileSize > 32 && /^(M4A |M4B |isom|mp4[12]|iso[2-9]|qt  )$/.test(ascii(data, 8, 4))) return 'm4a';

  for (let i = 0; i + 7 <= data.length; i++) {
    if (data[i] !== 255) continue;
    const b = data[i + 1];
    const c = data[i + 2];
    if ((b & 0xf6) === 0xf0 && ((c >> 2) & 15) < 13) {
      const length = ((data[i + 3] & 3) << 11) + (data[i + 4] << 3) + (data[i + 5] >> 5);
      const next = i + length;
      if (length > 7 && (next === fileSize ||
        (data[next] === 255 && (data[next + 1] & 254) === (b & 254) && data[next + 2] === c))) return 'aac';
    }
    if (mpegFrame(data, i, fileSize)) return 'mp3';
  }
  return null;
}

function mp3Timing(data, size) {
  for (let i = 0; i + 7 < data.length; i++) {
    const frame = mpegFrame(data, i, size);
    if (!frame) continue;
    const { side, frameSeconds, bitrate, rate } = frame;
    let cursor = i + 4 + side;
    if (['Xing', 'Info'].includes(ascii(data, cursor, 4))) {
      const flags = u32(data, cursor + 4);
      const frames = flags & 1 ? u32(data, cursor + 8) : 0;
      cursor += 12 + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
      let seconds = frames * frameSeconds;
      if (/^(LAME|Lavc|Lavf)/.test(ascii(data, cursor, 4))) {
        const delay = data[cursor + 21] * 16 + (data[cursor + 22] >> 4);
        const padding = (data[cursor + 22] & 15) * 256 + data[cursor + 23];
        if (seconds > (delay + padding) / rate) seconds -= (delay + padding) / rate;
      }
      if (seconds) return { frameSeconds, seconds };
    }
    if (ascii(data, i + 36, 4) === 'VBRI') {
      const frames = u32(data, i + 50);
      if (frames) return { frameSeconds, seconds: frames * frameSeconds };
    }
    return { frameSeconds, estimate: (size - i) * 8 / (bitrate * 1000) };
  }
  return {};
}

// Read only requested ranges. Cache small sequential headers and skip padding,
// unknown blocks and oversized images by offset. Limit both bytes and work.
function reader(handle, size) {
  let budget = 20 * 1024 * 1024;
  let cache = new Uint8Array();
  let start = 0;
  let calls = 0;
  return async (offset, length) => {
    if (offset < 0 || length < 0 || offset + length > size || ++calls > 5000) throw new Error('Invalid metadata range');
    if (offset >= start && offset + length <= start + cache.length) {
      return cache.subarray(offset - start, offset - start + length);
    }
    const amount = Math.min(size - offset, Math.max(length, 8192));
    if (amount > budget) throw new Error('Metadata read limit');
    budget -= amount;
    handle.offset = offset;
    let bytes = await handle.readBytes(amount);
    if (bytes.length < length) {
      // Providers can satisfy a single request with several short reads.
      const buffer = new Uint8Array(length);
      buffer.set(bytes);
      for (let n = bytes.length, parts = 0; n < length;) {
        if (++parts > 2048) throw new Error('Fragmented metadata');
        handle.offset = offset + n;
        const chunk = await handle.readBytes(length - n);
        if (!chunk.length) throw new Error('Short read');
        buffer.set(chunk, n);
        n += chunk.length;
      }
      bytes = buffer;
    }
    if (amount <= 8192) { cache = bytes; start = offset; }
    return bytes.subarray(0, length);
  };
}

export async function extractMetadata(handle, size) {
  const read = reader(handle, size);
  const head = await read(0, Math.min(8192, size));
  const offset = id3Length(head);
  if (offset >= size) return {};
  const audio = offset ? await read(offset, Math.min(8192, size - offset)) : head;
  const format = audioFormat(audio, size - offset);
  if (!format) return {};
  const tags = accumulator();
  const timing = format === 'mp3' ? mp3Timing(audio, size - offset) : {};
  try {
    if (offset) await readId3(head, read, tags, timing.frameSeconds);
    if (format === 'm4a') await readMp4Cover(read, offset, size, tags);
    if (format === 'flac') timing.seconds = await readFlac(read, offset, size, tags);
  } catch { tags.warn('Unreadable or oversized tags'); }
  const fields = normalized(tags, timing.seconds);
  if (!fields.duration && timing.estimate) {
    fields.duration = timing.estimate;
    fields.estimatedDuration = true;
  }
  return { format, fields, art: tags.art, lyrics: tags.lyrics, warnings: [...tags.warnings] };
}
