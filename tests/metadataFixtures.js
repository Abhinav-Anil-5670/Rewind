// Synthetic metadata and frame headers only. These are parser inputs, not recordings.
import { Buffer } from 'node:buffer';

export const bytes = (...values) => Buffer.concat(values.map(v =>
  typeof v === 'number' ? Buffer.from([v]) : Buffer.from(v)));
export function number(n, sync = false) {
  const radix = sync ? 128 : 256;
  return Buffer.from([3, 2, 1, 0].map(x => Math.floor(n / radix ** x) % radix));
}
export const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
export const apic = bytes(0, 'image/png', 0, 3, 0, png);
export function mp3(version, frames, flags = 0) {
  const parts = frames.map(([name, data, flag = 0]) => bytes(name, number(data.length, version === 4), 0, flag, data));
  const body = bytes(...parts);
  const audio = bytes(255, 251, 144, 0, Buffer.alloc(413));
  return bytes('ID3', version, 0, flags, number(body.length, true), body, audio, audio);
}
const little = n => number(n).reverse();
const block = (type, data) => bytes(type, number(data.length).subarray(1), data);
export function flac(values, image = png) {
  const stream = bytes(Buffer.alloc(10), number(44100 * 4096), number(44100 * 123), Buffer.alloc(16));
  const comments = bytes(little(0), little(values.length), ...values.map(v => bytes(little(Buffer.byteLength(v)), v)));
  const picture = bytes(number(3), number(9), 'image/png', Buffer.alloc(20), number(image.length), image);
  return bytes('fLaC', block(0, stream), block(6, picture), block(132, comments), 255, 248);
}
