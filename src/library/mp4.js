import { ART_LIMIT, ascii, u32 } from './metadata.js';

// Walk only the iTunes cover hierarchy. Skip audio/video payloads by offset.
export async function readMp4Cover(read, start, end, tags) {
  const children = { root: ['moov'], moov: ['udta', 'meta'], udta: ['meta'], meta: ['ilst'],
    ilst: ['covr'], covr: ['data'] };
  let boxes = 0;
  async function visit(parent, pos, limit) {
    while (pos + 8 <= limit && !tags.art) {
      if (++boxes > 2048) throw new Error('Too many atoms');
      const header = await read(pos, 8);
      const name = ascii(header, 4, 4);
      let size = u32(header, 0) || limit - pos;
      let body = pos + 8;
      if (size === 1) {
        const wide = await read(body, 8);
        size = u32(wide, 0) * 4294967296 + u32(wide, 4);
        body += 8;
      }
      const next = pos + size;
      if (next > limit || next < body) throw new Error('Invalid atom');
      if (children[parent].includes(name)) {
        if (name === 'data') {
          const length = next - body - 8;
          if (length > 0 && length <= ART_LIMIT) tags.picture(3, await read(body + 8, length));
          else tags.warn('Invalid or oversized MP4 cover');
        } else await visit(name, body + (name === 'meta' ? 4 : 0), next);
      }
      pos = next;
    }
  }
  await visit('root', start, end);
}
