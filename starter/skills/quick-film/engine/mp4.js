// 把 H.264 画面和 AAC（或 Opus）声音装进一个 MP4。索引放在最前面，边下边播。
function makeMp4({ W, H, fps, avcC, video, keys, audio }) {
  const u8 = (...n) => new Uint8Array(n), u16 = (n) => u8(n >> 8 & 255, n & 255), u32 = (...ns) => { const d = new DataView(new ArrayBuffer(ns.length * 4)); ns.forEach((n, i) => d.setUint32(i * 4, n >>> 0)); return new Uint8Array(d.buffer) }
  const cat = (ps) => { const o = new Uint8Array(ps.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of ps) { o.set(p, i); i += p.length } return o }
  const str = (s) => new TextEncoder().encode(s), zero = (n) => new Uint8Array(n)
  const box = (t, ...p) => { const b = cat(p); return cat([u32(b.length + 8), str(t), b]) }, full = (t, f, ...p) => box(t, u32(f), ...p)
  const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)
  const VT = fps * 1000, ms = Math.round(video.length / fps * 1000), SR = audio?.rate
  const stbl = (entry, delta, sizes, offs, sync) => box('stbl', full('stsd', 0, u32(1), entry), full('stts', 0, u32(1, sizes.length, delta)), ...(sync ? [full('stss', 0, u32(sync.length, ...sync))] : []),
    full('stsc', 0, u32(1, 1, 1, 1)), full('stsz', 0, u32(0, sizes.length), u32(...sizes)), full('stco', 0, u32(offs.length), u32(...offs)))
  const trak = (id, kind, ts, dur, table, edts = zero(0)) => { const v = kind === 'vide'
    return box('trak', full('tkhd', 3, u32(0, 0, id, 0, ms), zero(8), u16(0), u16(0), u16(v ? 0 : 0x100), u16(0), matrix, u32(v ? W * 65536 : 0, v ? H * 65536 : 0)), edts,
      box('mdia', full('mdhd', 0, u32(0, 0, ts, dur), u16(0x55c4), u16(0)), full('hdlr', 0, u32(0), str(kind), zero(12), str(v ? 'Video\0' : 'Sound\0')),
        box('minf', v ? full('vmhd', 1, zero(8)) : full('smhd', 0, zero(4)), box('dinf', full('dref', 0, u32(1), full('url ', 1))), table))) }
  const avc1 = box('avc1', zero(6), u16(1), zero(16), u16(W), u16(H), u32(0x480000, 0x480000, 0), u16(1), zero(32), u16(24), u16(0xffff), box('avcC', avcC))
  const desc = (tag, ...p) => { const b = cat(p); return cat([u8(tag, b.length), b]) }
  const head = () => [zero(6), u16(1), zero(8), u16(2), u16(16), zero(4), u32(SR * 65536)]
  const sound = () => audio.codec === 'opus'
    ? box('Opus', ...head(), box('dOps', u8(0, 2), u16(312), u32(SR), u16(0), u8(0)))
    : box('mp4a', ...head(), full('esds', 0, desc(3, u16(2), u8(0), desc(4, u8(0x40, 0x15, 0, 0, 0), u32(192000, 192000), desc(5, audio.config)), desc(6, u8(2)))))
  const vs = video.map((c) => c.length), as = audio ? audio.chunks.map((c) => c.length) : []
  const moov = (at) => { const off = (sizes) => sizes.map((n) => { const o = at; at += n; return o }), vo = off(vs), ao = off(as)
    const edts = audio && box('edts', full('elst', 0, u32(1, ms, audio.delay, 0x10000)))
    return box('moov', full('mvhd', 0, u32(0, 0, 1000, ms, 0x10000), u16(0x100), zero(10), matrix, zero(24), u32(3)),
      trak(1, 'vide', VT, vs.length * 1000, stbl(avc1, 1000, vs, vo, keys)), ...(audio ? [trak(2, 'soun', SR, as.length * audio.frame, stbl(sound(), audio.frame, as, ao), edts)] : [])) }
  const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41')), size = moov(0).length
  const data = [...video, ...(audio ? audio.chunks : [])], len = data.reduce((n, c) => n + c.length, 0)
  return new Blob([ftyp, moov(ftyp.length + size + 8), u32(len + 8), str('mdat'), ...data], { type: 'video/mp4' })
}
