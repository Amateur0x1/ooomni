// What the user recorded for one line, made ready to stand between the lines read by the AI:
// the silence and the mouse clicks at both ends go, and it gets as loud as the rest. Same numbers as speak.py.
import { RATE } from './wav.mjs';

const FRAME = RATE / 100; // 10 ms
const LOUD = 0.09;

/** The samples (16 bit) in, the samples out, with what the user should know about the take. */
export function polish(pcm) {
  const a = Float32Array.from({ length: pcm.length >> 1 }, (_, i) => pcm.readInt16LE(i * 2) / 32768);
  const peak = a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const frames = Array.from({ length: Math.floor(a.length / FRAME) }, (_, i) => Math.sqrt(a.subarray(i * FRAME, (i + 1) * FRAME).reduce((s, x) => s + x * x, 0) / FRAME));
  const sorted = [...frames].sort((x, y) => x - y);
  const at = (p) => sorted[Math.floor((sorted.length - 1) * p)] || 0;
  const voice = at(0.95);
  const floor = Math.max(0.003, voice * 0.05, Math.min(at(0.05) * 3, voice * 0.3));

  // Runs of sound; a pause under 0.15 s does not split them
  const runs = [];
  frames.forEach((v, i) => {
    if (v <= floor) return;
    if (runs.length && i - runs.at(-1)[1] <= 15) runs.at(-1)[1] = i;
    else runs.push([i, i]);
  });
  const click = (r) => r && r[1] - r[0] < 8;
  while (click(runs[0])) runs.shift();
  while (click(runs.at(-1))) runs.pop();
  if (!runs.length || voice < 0.004) throw new Error('没录到声音。看看麦克风选对了没有，再录一遍');

  const out = a.slice(Math.max(0, runs[0][0] * FRAME - 0.04 * RATE), Math.min(a.length, (runs.at(-1)[1] + 1) * FRAME + 0.08 * RATE));
  const fade = Math.min(RATE * 0.008, out.length >> 1);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[out.length - 1 - i] *= i / fade;
  }
  const voiced = out.filter((x) => Math.abs(x) > 0.01);
  const rms = Math.sqrt(voiced.reduce((s, x) => s + x * x, 0) / (voiced.length || 1)) || voice;
  const gain = Math.min(LOUD / rms, 0.95 / peak);
  const b = Buffer.alloc(out.length * 2);
  out.forEach((x, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x * gain)) * 32767), i * 2));
  return { pcm: b, warn: peak > 0.985 ? '太响，破音了，离麦克风远一点' : voice < 0.015 ? '有点小声，离麦克风近一点' : '' };
}
