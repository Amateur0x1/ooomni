// The only sound format used while working: WAV, 24000 Hz, one channel, 16 bit.
import fs from 'node:fs';

export const RATE = 24000;

/** The samples of a file as bytes; throws when it is not our format. */
export function readWav(file) {
  const b = fs.readFileSync(file);
  let format = null;
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE') {
    for (let at = 12; at + 8 <= b.length; ) {
      const id = b.toString('latin1', at, at + 4);
      const size = b.readUInt32LE(at + 4);
      if (id === 'fmt ') format = { channels: b.readUInt16LE(at + 10), rate: b.readUInt32LE(at + 12), bits: b.readUInt16LE(at + 22) };
      if (id === 'data' && format?.channels === 1 && format.rate === RATE && format.bits === 16) return b.subarray(at + 8, Math.min(b.length, at + 8 + size) & ~1);
      at += 8 + size + (size % 2);
    }
  }
  throw new Error(`不是 24000 Hz、单声道、16 位的 WAV：${file}`);
}

export const secondsOf = (pcm) => pcm.length / 2 / RATE;
export const silence = (seconds) => Buffer.alloc(Math.round(RATE * seconds) * 2);

export function writeWav(file, parts) {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(36 + size, 4);
  head.write('WAVEfmt ', 8, 'latin1');
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36, 'latin1');
  head.writeUInt32LE(size, 40);
  fs.writeFileSync(`${file}.part`, Buffer.concat([head, ...parts]));
  fs.renameSync(`${file}.part`, file);
}
