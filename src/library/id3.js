import { ART_LIMIT, TEXT_LIMIT, ascii, decode, u32 } from './metadata.js';

function syncSize(bytes, start) {
  let size = 0;
  for (let i = start; i < start + 4; i++) {
    if (bytes[i] > 127) return -1;
    size = size * 128 + bytes[i];
  }
  return size;
}

export function id3Length(head) {
  if (head.length < 10 || ascii(head, 0, 3) !== 'ID3') return 0;
  const size = syncSize(head, 6);
  return size < 0 ? 0 : 10 + size + (head[3] === 4 && (head[5] & 16) ? 10 : 0);
}

function unsync(input) {
  const result = new Uint8Array(input.length);
  let n = 0;
  for (let i = 0; i < input.length; i++) {
    result[n++] = input[i];
    if (input[i] === 255 && input[i + 1] === 0) i++;
  }
  return result.subarray(0, n);
}

function terminator(data, start, encoding) {
  const step = encoding === 1 || encoding === 2 ? 2 : 1;
  for (let i = start; i < Math.min(data.length, start + TEXT_LIMIT); i += step) {
    if (!data[i] && (step === 1 || !data[i + 1])) return { end: i, next: i + step };
  }
  throw new Error('Unterminated frame');
}

function frame(tags, name, data, frameSeconds) {
  const enc = data[0];
  if (enc > 3) return tags.warn('Unsupported ID3 encoding');
  if (name === 'PIC') {
    const description = terminator(data, 5, enc);
    return tags.picture(data[4], data.subarray(description.next));
  }
  if (name === 'APIC') {
    const mime = terminator(data, 1, 0);
    const description = terminator(data, mime.next + 1, enc);
    return tags.picture(data[mime.next], data.subarray(description.next));
  }
  if (name === 'TXXX' || name === 'USLT' || name === 'SYLT') {
    const start = name === 'TXXX' ? 1 : name === 'USLT' ? 4 : 6;
    const { end, next } = terminator(data, start, enc);
    let le = data[start] === 255;
    const description = decode(data.subarray(start, end), enc).trim();
    if (name === 'TXXX') return tags.put(description, decode(data.subarray(next), enc, le));
    const language = ascii(data, 1, 3).replace(/\0/g, '');
    const info = { language, description };
    if (name === 'USLT') return tags.textLyrics(name, decode(data.subarray(next), enc, le), info);
    const scale = data[4] === 2 ? 1 : data[4] === 1 && frameSeconds ? frameSeconds * 1000 : 0;
    if (!scale) return tags.warn('Unknown SYLT clock');
    const entries = [];
    for (let i = next; i < data.length && entries.length < 8192;) {
      const part = terminator(data, i, enc);
      if (part.next + 4 > data.length) break;
      if (enc === 1 && (data[i] === 255 || data[i] === 254)) le = data[i] === 255;
      const text = decode(data.subarray(i, part.end), enc, le);
      entries.push({ text, timeMs: Math.round(u32(data, part.next) * scale) });
      i = part.next + 4;
    }
    if (entries.some(entry => entry.text.trim())) {
      tags.candidate({ source: name, kind: 'sylt', contentType: data[5], entries, ...info });
    }
    return;
  }
  tags.put(name, decode(data.subarray(1), enc));
}

export async function readId3(head, read, tags, frameSeconds) {
  const version = head[3];
  if (![2, 3, 4].includes(version)) return tags.warn('Unsupported ID3 version');
  const v2 = version === 2;
  if (v2 && (head[5] & 64)) return tags.warn('Compressed ID3 tag');
  const aliases = { TT2: 'TIT2', TP1: 'TPE1', TP2: 'TPE2', TAL: 'TALB', TCO: 'TCON',
    TRK: 'TRCK', TPA: 'TPOS', TYE: 'TYER', ULT: 'USLT', SLT: 'SYLT', TXX: 'TXXX' };
  const headerSize = v2 ? 6 : 10;
  const v4 = version === 4;
  const size = (data, offset) => v4 ? syncSize(data, offset) : u32(data, offset);
  let end = 10 + syncSize(head, 6);
  let pos = 10;
  // v2.3 applies unsynchronisation before frame boundaries can be read.
  // v2.4 counts the inserted bytes in each frame's size.
  if (!v4 && (head[5] & 128)) {
    if (end - pos > ART_LIMIT + TEXT_LIMIT) return tags.warn('Oversized unsynchronised tag');
    const plain = unsync(await read(pos, end - pos));
    read = async (at, length) => plain.subarray(at - 10, at - 10 + length);
    end = plain.length + 10;
  }
  if (head[5] & 64) {
    const length = size(await read(pos, 4), 0);
    if (length < 4 || pos + length > end) return tags.warn('Invalid extended ID3 header');
    pos += length + (v4 ? 0 : 4);
  }
  for (let count = 0; pos + headerSize <= end && count < 1024; count++) {
    const header = await read(pos, headerSize);
    if (!header[0]) break;
    const raw = ascii(header, 0, v2 ? 3 : 4);
    const name = v2 ? aliases[raw] ?? raw : raw;
    const length = v2 ? header[3] * 65536 + header[4] * 256 + header[5] : size(header, 4);
    const flags = v2 ? 0 : header[9];
    pos += headerSize;
    if (length < 0 || pos + length > end || !/^[A-Z0-9]+$/.test(raw)) return tags.warn('Invalid ID3 frame');
    const at = pos;
    pos += length;
    if (!length || !(name.startsWith('T') || ['USLT', 'SYLT', 'APIC', 'PIC'].includes(name))) continue;
    if (flags & (v4 ? 12 : 192)) { tags.warn('Encrypted or compressed frame'); continue; }
    if (length > (['PIC', 'APIC'].includes(name) ? ART_LIMIT + 1024 : TEXT_LIMIT)) {
      tags.warn('Oversized ' + name);
      continue;
    }
    let data = await read(at, length);
    if (v4 && ((flags & 2) || (head[5] & 128))) data = unsync(data);
    if (flags & (v4 ? 64 : 32)) data = data.subarray(1);
    if (v4 && (flags & 1)) data = data.subarray(4);
    try { frame(tags, name, data, frameSeconds); }
    catch { tags.warn('Invalid ' + name); }
  }
}
