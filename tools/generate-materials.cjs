/* global __dirname */
const { Buffer } = require("node:buffer");
// Run with Node 24 from any directory. No input assets, samples or plugins.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function noise(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function chunk(name, bytes) {
  const out = Buffer.alloc(12 + bytes.length);
  out.writeUInt32BE(bytes.length);
  out.write(name, 4);
  bytes.copy(out, 8);
  out.writeUInt32BE(zlib.crc32(out.subarray(4, -4)), out.length - 4);
  return out;
}

// Fine horizontal grain, translucent highlights and shadows over each finish.
function satin() {
  const random = noise(6382);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(256);
  header.writeUInt32BE(128, 4);
  header.set([8, 6], 8);
  const pixels = Buffer.alloc(128 * 1025);
  for (let y = 0; y < 128; y++) {
    const tone = random() < 0.55 ? 255 : 0;
    const base = 2 + 11 * random();
    for (let x = 0; x < 256; x += 8) {
      const alpha = Math.round(base + 3 * random());
      for (let i = x; i < x + 8; i++) {
        pixels.set([tone, tone, tone, alpha], y * 1025 + 1 + i * 4);
      }
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

// Mechanical detent. Damped impact, spring resonance and a short noise burst.
function click() {
  const random = noise(218);
  const rate = 44100;
  const samples = 616;
  const wav = Buffer.alloc(44 + 2 * samples);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(2 * rate, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(2 * samples, 40);
  for (let i = 0; i < samples; i++) {
    const t = i / rate;
    const ring = hz => Math.sin(2 * Math.PI * hz * t);
    const sound = 0.65 * ring(1850) + 0.23 * ring(3720) + (random() - 0.5) * 1.06;
    const envelope = Math.min(1, i / 5, (samples - i - 1) / 36) * Math.exp(-435 * t);
    wav.writeInt16LE(Math.round(16800 * envelope * sound), 44 + i * 2);
  }
  return wav;
}

for (const [name, data] of [['materials/satin.png', satin()], ['wheel-click.wav', click()]]) {
  const file = path.join(__dirname, '..', 'assets', name);
  if (process.argv.includes('--check')) {
    if (!fs.readFileSync(file).equals(data)) throw Error('Unexpected asset ' + name);
  } else fs.writeFileSync(file, data);
}
