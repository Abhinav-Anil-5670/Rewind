import { ART_LIMIT, TEXT_LIMIT, decode, u32 } from './metadata.js';

// Decode directly from ASCII bytes without allocating a second large string.
function fromBase64(input) {
  const out = new Uint8Array(Math.floor(input.length * 3 / 4));
  let value = 0, bits = 0, n = 0;
  for (const c of input) {
    if (c === 61) break;
    if (c === 10 || c === 13 || c === 32) continue;
    const digit = c >= 65 && c <= 90 ? c - 65 : c >= 97 && c <= 122 ? c - 71 :
      c >= 48 && c <= 57 ? c + 4 : c === 43 ? 62 : c === 47 ? 63 : -1;
    if (digit < 0) throw new Error('Invalid picture encoding');
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[n++] = value >>> bits;
    }
  }
  return out.subarray(0, n);
}

async function comments(read, start, end, tags) {
  let pos = start;
  async function length() {
    if (pos + 4 > end) throw new Error('Truncated Vorbis comment');
    const value = u32(await read(pos, 4), 0, true);
    pos += 4;
    return value;
  }
  const vendor = await length();
  pos += vendor;
  const count = await length();
  for (let i = 0; i < Math.min(count, 1024); i++) {
    const size = await length();
    if (pos + size > end) throw new Error('Invalid comment length');
    const prefix = await read(pos, Math.min(65, size));
    const split = prefix.indexOf(61);
    if (split > 0) {
      const key = decode(prefix.subarray(0, split));
      const field = key.toUpperCase();
      if (field === 'METADATA_BLOCK_PICTURE' || field === 'COVERART') {
        if (size > (ART_LIMIT + 4096) * 4 / 3) tags.warn('Oversized Vorbis picture');
        else if (tags.art?.type !== 3) {
          try {
            const image = fromBase64(await read(pos + split + 1, size - split - 1));
            if (field === 'COVERART') tags.picture(0, image);
            else picture(image, tags);
          } catch { tags.warn('Invalid Vorbis picture'); }
        }
      } else if (size <= TEXT_LIMIT) tags.put(key, decode(await read(pos + split + 1, size - split - 1)));
      else tags.warn('Oversized Vorbis comment');
    }
    pos += size;
  }
}

function picture(data, tags) {
  const type = u32(data, 0);
  let pos = 8 + u32(data, 4);
  pos += 4 + u32(data, pos) + 16;
  const size = u32(data, pos);
  if (pos + 4 + size > data.length) return tags.warn('Truncated FLAC picture');
  tags.picture(type, data.subarray(pos + 4, pos + 4 + size));
}

export async function readFlac(read, pos, fileSize, tags) {
  pos += 4;
  let duration;
  for (let i = 0; i < 512; i++) {
    const header = await read(pos, 4);
    const size = u32(header, 0) & 0xffffff;
    const type = header[0] & 127;
    pos += 4;
    if (pos + size > fileSize) { tags.warn('Truncated FLAC metadata'); break; }
    try {
      if (type === 0 && size === 34) {
        const stream = await read(pos, 34);
        const rate = u32(stream, 10) >>> 12;
        const samples = (stream[13] & 15) * 4294967296 + u32(stream, 14);
        if (rate && samples) duration = samples / rate;
      }
      if (type === 4) await comments(read, pos, pos + size, tags);
      if (type === 6) {
        if (size <= ART_LIMIT + 4096) picture(await read(pos, size), tags);
        else tags.warn('Oversized FLAC picture');
      }
    } catch { tags.warn('Unreadable FLAC metadata block'); }
    pos += size;
    if (header[0] & 128) break;
  }
  return duration;
}
