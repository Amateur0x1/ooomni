import { encodeWav } from '@/lib/wav'

// 直接拿麦克风的原始声音，不经过浏览器的压缩
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  process([input]) { if (input[0]) this.port.postMessage(input[0].slice()); return true }
})`
const RATE = 48000

export interface Mic {
  id: string
  name: string
  start: () => void
  stop: () => Promise<Blob>
  level: () => number
  close: () => void
}

/** 打开麦克风，一直开着等录，这样按下去就开始，不会吃掉第一个字 */
export async function openMic(deviceId: string, onLost: () => void): Promise<Mic> {
  const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
  const ask = (id: string) => navigator.mediaDevices.getUserMedia({ audio: { ...raw, ...(id && { deviceId: { exact: id } }) } })
  // 上次选的麦克风拔掉了，就用默认的
  const stream = await ask(deviceId).catch((e) => (deviceId && e?.name !== 'NotAllowedError' ? ask('') : Promise.reject(e)))
  const ctx = new AudioContext({ sampleRate: RATE })
  const close = () => {
    stream.getTracks().forEach((t) => t.stop())
    if (ctx.state !== 'closed') void ctx.close()
  }
  try {
    const url = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }))
    await ctx.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url))
    await ctx.resume()
    const tap = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' })
    ctx.createMediaStreamSource(stream).connect(tap).connect(ctx.destination) // 它不出声，接上才会一直跑
    let parts: Float32Array[] | null = null
    let level = 0
    tap.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const peak = e.data.reduce((m, x) => Math.max(m, Math.abs(x)), 0)
      level = Math.max(peak, level * 0.97)
      parts?.push(e.data)
    }
    const track = stream.getAudioTracks()[0]
    track.onended = onLost
    return {
      id: track.getSettings().deviceId || '',
      name: track.label,
      start: () => { parts = [] },
      stop: async () => {
        await new Promise((r) => setTimeout(r, 150)) // 声音到这里会晚一点点，等它收完
        const got = parts || []
        parts = null
        const all = new Float32Array(got.reduce((n, p) => n + p.length, 0))
        got.reduce((at, p) => (all.set(p, at), at + p.length), 0)
        return new Blob([encodeWav(all, RATE)], { type: 'audio/wav' })
      },
      level: () => level,
      close,
    }
  } catch (e) {
    close()
    throw e
  }
}
