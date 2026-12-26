// 读 m3u8：选清晰度、列分片、解 AES-128。带版权保护（DRM）的和直播不处理。

const attrs = (s) => {
  const out = {}
  for (const m of s.matchAll(/([A-Z0-9-]+)=("([^"]*)"|[^,]*)/g)) out[m[1]] = m[3] ?? m[2]
  return out
}

export function parseM3u8(text, baseUrl) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (!lines[0]?.startsWith('#EXTM3U')) throw new Error('这不是有效的 m3u8')
  const abs = (u) => new URL(u, baseUrl).href
  const variants = []
  const audios = []
  const segments = []
  let next = null
  let key = null
  let map = null
  let range = null
  let rangeEnd = 0
  let seq = 0
  let duration = 0
  let ended = false

  for (const line of lines) {
    if (line.startsWith('#EXT-X-STREAM-INF:')) next = attrs(line.slice(18))
    else if (line.startsWith('#EXT-X-MEDIA:')) {
      const a = attrs(line.slice(13))
      if (a.TYPE === 'AUDIO' && a.URI) audios.push({ url: abs(a.URI), group: a['GROUP-ID'], isDefault: a.DEFAULT === 'YES' })
    } else if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) seq = Number(line.slice(22)) || 0
    else if (line.startsWith('#EXT-X-KEY:')) {
      const a = attrs(line.slice(11))
      key = a.METHOD === 'NONE' ? null : { method: a.METHOD, url: a.URI ? abs(a.URI) : null, iv: a.IV || null, format: a.KEYFORMAT || 'identity' }
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const a = attrs(line.slice(11))
      const [len, off] = (a.BYTERANGE || '').split('@').map(Number)
      map = { url: abs(a.URI), range: a.BYTERANGE ? [off || 0, (off || 0) + len - 1] : null }
    } else if (line.startsWith('#EXT-X-BYTERANGE:')) {
      const [len, off] = line.slice(17).split('@').map(Number)
      const start = Number.isFinite(off) ? off : rangeEnd
      range = [start, start + len - 1]
      rangeEnd = start + len
    } else if (line.startsWith('#EXTINF:')) duration += parseFloat(line.slice(8)) || 0
    else if (line === '#EXT-X-ENDLIST') ended = true
    else if (!line.startsWith('#')) {
      if (next) {
        variants.push({
          url: abs(line),
          bandwidth: Number(next.BANDWIDTH) || 0,
          height: Number((next.RESOLUTION || '').split('x')[1]) || 0,
          audio: next.AUDIO || null,
        })
        next = null
      } else {
        segments.push({ url: abs(line), key, map, range, seq: seq++ })
        range = null
      }
    }
  }
  if (variants.length) {
    variants.sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth)
    return { master: true, variants, audios }
  }
  return { master: false, segments, duration, live: !ended, fmp4: Boolean(map) }
}

export function checkPlayable(list) {
  if (list.live) throw new Error('这是直播，等有回放再收')
  if (!list.segments.length) throw new Error('m3u8 里没有分片')
  if (list.segments.some((s) => s.key && (s.key.method !== 'AES-128' || s.key.format !== 'identity' || !s.key.url))) {
    throw new Error('这个视频有版权保护（DRM），不能收。可以只存链接和封面')
  }
}

const ivBytes = (seg) => {
  const iv = new Uint8Array(16)
  if (seg.key.iv) {
    const hex = seg.key.iv.replace(/^0x/i, '').padStart(32, '0')
    for (let i = 0; i < 16; i++) iv[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  } else new DataView(iv.buffer).setUint32(12, seg.seq)
  return iv
}

/** 按顺序给出每一段的字节。getBytes(url, range) 由调用方提供。 */
export async function* readSegments(list, getBytes) {
  const keys = new Map()
  let lastMap = ''
  for (const seg of list.segments) {
    const mapId = seg.map ? `${seg.map.url}|${seg.map.range}` : ''
    if (mapId && mapId !== lastMap) {
      lastMap = mapId
      yield await getBytes(seg.map.url, seg.map.range)
    }
    let bytes = await getBytes(seg.url, seg.range)
    if (seg.key) {
      if (!keys.has(seg.key.url)) {
        const raw = await getBytes(seg.key.url, null)
        keys.set(seg.key.url, await crypto.subtle.importKey('raw', raw, 'AES-CBC', false, ['decrypt']))
      }
      bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: ivBytes(seg) }, keys.get(seg.key.url), bytes))
    }
    yield bytes
  }
}
