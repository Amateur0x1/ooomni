// 录音或任意音频文件 -> 24000 Hz、单声道、16 位 WAV，音色库只收这一种
const RATE = 24000

export async function toWav(source: Blob): Promise<{ wav: Blob; seconds: number }> {
  const ctx = new OfflineAudioContext(1, 1, RATE)
  let decoded: AudioBuffer
  try {
    decoded = await ctx.decodeAudioData(await source.arrayBuffer())
  } catch {
    throw new Error('这个文件听不了，换成 m4a、mp3 或 wav 试试')
  }
  // 几个声道合成一个
  const mix = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * RATE)), RATE)
  const node = mix.createBufferSource()
  node.buffer = decoded
  node.connect(mix.destination)
  node.start()
  const samples = (await mix.startRendering()).getChannelData(0)
  return { wav: new Blob([encodeWav(samples)], { type: 'audio/wav' }), seconds: samples.length / RATE }
}

export function encodeWav(samples: Float32Array, rate = RATE): ArrayBuffer {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  out.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  out.setUint32(16, 16, true)
  out.setUint16(20, 1, true)
  out.setUint16(22, 1, true)
  out.setUint32(24, rate, true)
  out.setUint32(28, rate * 2, true)
  out.setUint16(32, 2, true)
  out.setUint16(34, 16, true)
  text(36, 'data')
  out.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true))
  return out.buffer as ArrayBuffer
}

export const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] || '')
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
