// 一句话短片：读 film.json，一束光从头走到尾。render(t) 只看时间，同一秒永远画出同一帧。
const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id), cv = $('cv')
const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif', INK = '#f6f8f1', N = 16, P = 100, FPS = 30
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k
const io = (x) => { x = cl(x); return x * x * x * (x * (x * 6 - 15) + 10) }, out = (x) => 1 - (1 - cl(x)) ** 4, back = (x) => { x = cl(x); return 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2 }
let sd = 7; const R = () => (sd = sd * 16807 % 2147483647) / 2147483647
const rnd = [...Array(7)].map(() => [...Array(N)].map(() => ({ ph: R() * 6.28, a: R(), w: .5 + R() })))
const hex = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16))
let F, W, H, WIDE, LIME, LM, COL, SC, END, g = cv.getContext('2d'), MIX

// 圆角矩形一圈，从上边中点开始
const rrect = (cx, cy, w, h, r, s) => {
  r = Math.min(r, w / 2, h / 2); const a = w / 2 - r, b = h / 2 - r, q = Math.PI * r / 2, L = 4 * a + 4 * b + 4 * q; let d = ((s % 1 + 1) % 1) * L
  const arc = (x, y, n, d) => [cx + x + Math.cos(n + d / r) * r, cy + y + Math.sin(n + d / r) * r]
  if (d < a) return [cx + d, cy - h / 2]; d -= a; if (d < q) return arc(a, -b, -Math.PI / 2, d); d -= q
  if (d < 2 * b) return [cx + w / 2, cy - b + d]; d -= 2 * b; if (d < q) return arc(a, b, 0, d); d -= q
  if (d < 2 * a) return [cx + a - d, cy + h / 2]; d -= 2 * a; if (d < q) return arc(-a, b, Math.PI / 2, d); d -= q
  if (d < 2 * b) return [cx - w / 2, cy + b - d]; d -= 2 * b; if (d < q) return arc(-a, -b, Math.PI, d); d -= q
  return [cx - a + d, cy - h / 2] }
const box = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, r)) }
const glow = (x, y, r, a, c = LM) => { if (a <= 0 || r <= 0) return; const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r) }
const font = (z, w = 600) => { g.font = `${w} ${z}px ${FONT}` }
const text = (s, x, y, z, o = {}) => { g.save(); g.globalAlpha *= o.a ?? 1; g.fillStyle = o.c || INK; font(z, o.w); g.textAlign = o.al || 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); g.restore() }
const fit = (s, z, max) => { font(z); const w = g.measureText(s).width; return w > max ? z * max / w : z }
const cover = (m, x, y, w, h, top = .5) => { const k = Math.max(w / m.naturalWidth, h / m.naturalHeight), sw = w / k, sh = h / k; g.drawImage(m, (m.naturalWidth - sw) / 2, (m.naturalHeight - sh) * top, sw, sh, x, y, w, h) }

// ---- 每种画面：多长、光线站成什么形状、画什么、什么时候响
const grid = (n) => { const cols = n < 4 ? n : n === 4 ? 2 : 3, rows = Math.ceil(n / cols), gap = 28, w = Math.min(440, (920 - gap * (cols - 1)) / cols), h = Math.min((720 - gap * (rows - 1)) / rows, w * 1.3)
  return [...Array(n)].map((_, i) => { const row = Math.floor(i / cols), c = row === rows - 1 ? n - cols * (rows - 1) : cols; return { x: (i % cols - (c - 1) / 2) * (w + gap), y: (row - (rows - 1) / 2) * (h + gap), w, h } }) }
const BAR = [900, 168], CURVE = (x) => (1 - Math.exp(-3.2 * x)) / (1 - Math.exp(-3.2))
const KIND = {
  say: { mid: true, dur: (s) => Math.max(2.4, 1.5 + s.text.length * .1),
    prep: (s) => { s.sent = s.dur - .75; s.cues = [['click', s.sent]] },
    shape: (s, i, u, k) => rrect(0, 0, BAR[0] + u * 10, BAR[1] + u * 10, 84, k + i / 7), keep: (s, t) => .5 * io((t - s.sent) / .25),
    draw: (s, t) => { const a = io(t / .4), n = Math.floor(cl((t - .5) / (s.sent - .9)) * s.text.length + .001), on = t > s.sent, z = fit(s.text, 62, 640), press = 1 - .12 * Math.sin(Math.PI * cl((t - s.sent + .1) / .25))
      g.globalAlpha *= a; g.fillStyle = '#10150b'; box(-450, -84, 900, 168, 84); g.fill(); g.strokeStyle = on ? LIME : `rgba(${LM},.35)`; g.lineWidth = 4; g.stroke()
      const said = s.text.slice(0, n); text(said, -385, 3, z, { al: 'left' }); font(z); if (t % .9 < .55 || n < s.text.length) { g.fillStyle = LIME; g.fillRect(-381 + g.measureText(said).width, -z * .55, 5, z * 1.1) }
      g.translate(372, 0); g.scale(press, press); glow(0, 0, 170, on ? .5 : 0); g.fillStyle = n >= s.text.length ? LIME : '#3a4430'; g.beginPath(); g.arc(0, 0, 48, 0, 7); g.fill()
      g.strokeStyle = '#11180a'; g.lineWidth = 8; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, 20); g.lineTo(0, -18); g.moveTo(-16, -3); g.lineTo(0, -20); g.lineTo(16, -3); g.stroke() } },
  cards: { dur: (s) => 2.9 + s.items.length * .25,
    prep: (s) => { s.items = s.items.map((q) => typeof q === 'string' ? (/\.(svg|png|jpe?g|webp|gif)$/i.test(q) ? { image: q } : { label: q }) : q); s.at = (i) => .75 + i * .25; s.cues = s.items.map((_, i) => ['pop', s.at(i)]); s.grid = grid(s.items.length) },
    shape: (s, i, u, k) => { const c = s.grid[i % s.grid.length]; const [x, y] = rrect(c.x, c.y, c.w + u * 10, c.h + u * 10, 30, k + (i >= s.grid.length ? .5 : 0)); return [x, y] }, keep: (s, t) => 1 - .75 * io((t - s.at(s.items.length)) / .6),
    draw: (s, t) => s.items.forEach((q, i) => { const c = s.grid[i], k = back((t - s.at(i)) / .45); if (t < s.at(i)) return; g.save(); g.translate(c.x, c.y); g.scale(k, k); g.globalAlpha *= cl((t - s.at(i)) / .15); box(-c.w / 2, -c.h / 2, c.w, c.h, 30); g.clip(); g.fillStyle = '#1a2112'; g.fillRect(-c.w / 2, -c.h / 2, c.w, c.h)
      if (q.img) cover(q.img, -c.w / 2, -c.h / 2, c.w, c.h); if (q.label) { if (q.img) { const l = g.createLinearGradient(0, c.h / 2 - 130, 0, c.h / 2); l.addColorStop(0, '#0000'); l.addColorStop(1, '#000c'); g.fillStyle = l; g.fillRect(-c.w / 2, c.h / 2 - 130, c.w, 130) } text(q.label, 0, q.img ? c.h / 2 - 42 : 0, fit(q.label, q.img ? 40 : 54, c.w - 44)) } g.restore() }) },
  screen: { dur: () => 4.2, prep: (s) => { s.cues = [] ; s.fw = WIDE ? 1000 : 940; s.fh = 740 },
    shape: (s, i, u, k) => rrect(0, 0, s.fw + (u + (i - 3) * .3) * 14, s.fh + (u + (i - 3) * .3) * 14, 34, k + i / 7), keep: (s, t) => 1 - .7 * io((t - 1.2) / .7),
    draw: (s, t) => { const a = io((t - .6) / .6), w = s.fw, h = s.fh; g.globalAlpha *= a; box(-w / 2, -h / 2, w, h, 32); g.save(); g.clip(); g.fillStyle = '#10150b'; g.fillRect(-w / 2, -h / 2, w, h); const z = 1 + .04 * cl(t / s.dur); g.scale(z, z); if (s.img) cover(s.img, -w / 2, -h / 2, w, h, io((t - 1.3) / (s.dur - 2)) * (s.scroll ?? 1)); g.restore() } },
  points: { dur: (s) => 2.7 + s.items.length * .5, prep: (s) => { s.at = (i) => .8 + i * .5; s.gap = Math.min(170, 700 / s.items.length); s.y = (i) => (i - (s.items.length - 1) / 2) * s.gap; s.cues = s.items.map((_, i) => ['pop', s.at(i)]) },
    shape: (s, i, u, k) => { const n = i % s.items.length, y = s.y(n); return rrect(-400, y, 84 + u * 16, 84 + u * 16, 50, k + (i >= s.items.length ? .5 : 0)) }, keep: () => .55,
    draw: (s, t) => { const z = Math.min(...s.items.map((q) => fit(q, 66, 740))); s.items.forEach((q, i) => { const k = out((t - s.at(i)) / .5), y = s.y(i); if (t < s.at(i)) return; g.fillStyle = LIME; g.beginPath(); g.arc(-400, y, 34 * back((t - s.at(i)) / .4), 0, 7); g.fill(); g.strokeStyle = '#11180a'; g.lineWidth = 8; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(-415, y + 1); g.lineTo(-404, y + 13); g.lineTo(-384, y - 12); g.globalAlpha = k; g.stroke(); text(q, -320 + (1 - k) * 40, y + 3, z, { al: 'left', a: k }) }) } },
  number: { dur: () => 3.9, prep: (s) => { s.cues = [['ding', 2.2]] },
    shape: (s, i, u, k, t) => { const x = k * io((t - .5) / 1.7), e = (s.to >= (s.from || 0)) ? CURVE(x) : 1 - CURVE(x); return [mix(-430, 430, x), 330 - e * 430 + (u + (i - 3) * .9) * 7 * Math.sin(3.14 * Math.min(1, k * 1.02))] }, keep: () => .5,
    draw: (s, t) => { const k = io((t - .5) / 1.7), v = mix(s.from || 0, s.to, CURVE(k)), d = String(s.to).split('.')[1]?.length || 0, w = v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) + (s.unit || ''); text(w, 0, -230, fit(w, 190, 900), { a: io((t - .3) / .4), c: LIME }); const up = s.to >= (s.from || 0) ? CURVE(k) : 1 - CURVE(k); glow(mix(-430, 430, k), 330 - up * 430, 120, .6 * io((t - .5) / .3)) } },
  end: { mid: true, dur: () => 4.4, prep: (s) => { s.cues = [['ding', .95]] },
    shape: (s, i, u, k) => { const z = mix(250, 330, (i + u + .5) / 7); return rrect(0, -190, z, z, z * .39, k + i / 7) }, keep: () => .5,
    draw: (s, t) => { const a = io((t - .8) / .5), k = back((t - .8) / .5); glow(0, -190, 420, .3 * a); g.save(); g.translate(0, -190); if (t > .8) { g.scale(k, k); if (s.img) { box(-105, -105, 210, 210, 78); g.clip(); cover(s.img, -105, -105, 210, 210) } else text([...s.name][0], 0, 6, 130, { c: LIME }) } g.restore()
      const up = (d) => out((t - d) / .5); text(s.name, 0, 70 + (1 - up(1.1)) * 40, fit(s.name, 120, 940), { a: up(1.1) }); if (s.line) text(s.line, 0, 190 + (1 - up(1.4)) * 30, fit(s.line, 58, 900), { a: up(1.4), c: '#d5dcc6' })
      if (s.tag) { const z = 46, e = up(1.8); font(z); const w = g.measureText(s.tag).width + 64; g.globalAlpha *= e; g.fillStyle = LIME; box(-w / 2, 262, w, 82, 41); g.fill(); text(s.tag, 0, 305, z, { c: '#11180a' }) } } },
}
const NAMES = Object.keys(KIND).join('、')
function fail(m) { throw new Error('film.json：' + m) }
const load = (src) => new Promise((ok, bad) => { const m = new Image(); m.onload = () => ok(m); m.onerror = () => bad(new Error('film.json：打不开图片 ' + src)); m.src = '/film/' + src.split('/').map(encodeURIComponent).join('/') })
async function build() {
  F = await fetch('/film.json').then((r) => r.json()).then((d) => d.error ? fail(d.error) : d)
  const ratio = Q.get('ratio') || F.ratio || '3:4', size = { '3:4': [1080, 1440], '9:16': [1080, 1920], '16:9': [1920, 1080] }[ratio]; if (!size) fail('ratio 只能是 3:4、9:16、16:9')
  ;[W, H] = size; WIDE = W > H; cv.width = W; cv.height = H; LIME = F.color || '#bff037'; if (!/^#[0-9a-f]{6}$/i.test(LIME)) fail('color 写成 #bff037 这样'); LM = hex(LIME)
  COL = (F.colors || ['#ff4f6d', '#37e0d8', '#ff8ab4', '#bff037', '#ffa64d', '#8b9dff', '#f1f3ea']).map(hex)
  if (!F.scenes?.length) fail('scenes 是空的'); let at = 0
  SC = F.scenes.map((s, n) => { const K = KIND[s.type], here = `第 ${n + 1} 段`; if (!K) fail(`${here}的 type 只能是 ${NAMES}`)
    for (const k of { say: ['text'], cards: ['items'], screen: ['image'], points: ['items'], number: ['to'], end: ['name'] }[s.type]) if (s[k] === undefined || s[k] === '') fail(`${here}（${s.type}）少了 ${k}`)
    if (s.items && (!Array.isArray(s.items) || !s.items.length || s.items.length > (s.type === 'cards' ? 6 : 5))) fail(`${here}的 items 要 1 到 ${s.type === 'cards' ? 6 : 5} 个`)
    s = { ...s }; s.dur = s.dur || K.dur(s); if (s.dur < 1.5) fail(`${here}太短，至少 1.5 秒`); K.prep(s); s.K = K; s.t0 = at; at += s.dur; return s })
  END = Math.round(at * FPS) / FPS
  await Promise.all(SC.flatMap((s) => [...(s.type === 'cards' ? s.items.filter((q) => q.image).map(async (q) => { q.img = await load(q.image) }) : []), ...(s.image || s.logo ? [load(s.image || s.logo).then((m) => { s.img = m })] : [])]))
}

// ---- 画
const place = (s) => s.K.mid ? { x: W / 2, y: H * (s.type === 'end' ? .5 : .47), z: WIDE ? .95 : 1 } : WIDE ? { x: 1365, y: 540, z: .98 } : { x: 540, y: H * .4, z: 1 }
function point(n, i, j, k, t) { const s = SC[n], u = j / (N - 1) - .5, r = rnd[i][j], at = (m) => { const q = SC[m], o = place(q), [x, y] = q.K.shape(q, i, u, k, t - q.t0); return [o.x + x * o.z, o.y + y * o.z] }
  const p = at(n); if (!n) return p; const e = io((t - s.t0 + .25 - i * .045 - k * .2 - r.a * .08) / .75); if (e >= 1) return p
  const b = at(n - 1), a = Math.sin(Math.PI * e) * 60; return [mix(b[0], p[0], e) + Math.sin(k * 7 + r.ph + t * 2) * a, mix(b[1], p[1], e) + Math.cos(k * 6 + r.ph * 1.7 + t * 2) * a] }
function strands(n, t) { const s = SC[n], u = t - s.t0; let a = s.K.keep(s, u); if (n) a = mix(1, a, io((u - .9) / .4)); if (a < .01) return
  g.save(); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round'
  const lime = s.K.mid || s.type === 'number' ? io(u / .8) : 1 - io(u / .8)
  for (let i = 0; i < 7; i++) { const c = COL[i % COL.length].map((v, x) => Math.round(mix(v, LM[x], n || s.K.mid ? lime : 0)))
    for (let j = 0; j < N; j++) { g.beginPath(); for (let k = 0; k <= P; k++) { const [x, y] = point(n, i, j, k / P, t); k ? g.lineTo(x, y) : g.moveTo(x, y) } const q = a * (.42 + .5 * rnd[i][j].a)
      if (j % 5 === 2) { g.strokeStyle = `rgba(${c},${q * .1})`; g.lineWidth = 16; g.stroke() } g.strokeStyle = `rgba(${c},${q})`; g.lineWidth = 1.5 * rnd[i][j].w + .5; g.stroke() } }
  g.restore() }
function caption(s, u) { if (!s.caption) return; const f = io((s.dur - u) / .3), parts = s.caption.split('|'); let n = 0; if (f <= 0) return
  const line = (chars, x, y, z) => { font(z); for (const [ch, c] of chars) { const k = out((u - .35 - n++ * .05) / .55); text(ch, x, y + (1 - k) * 46, z, { al: 'left', a: k * f, c, w: 700 }); font(z, 700); x += g.measureText(ch).width } }
  const side = WIDE && !s.K.mid, z = side ? Math.min(...parts.map((p) => fit(p, 138, 700))) : fit(parts.join(''), WIDE ? 104 : 112, W - 130) * .97, chars = parts.map((p, i) => [...p].map((ch) => [ch, i ? LIME : INK]))
  let y; if (side) { chars.forEach((c, i) => line(c, 120, 540 + (i - (parts.length - 1) / 2) * z * 1.32, z)); y = 540 + (parts.length + 1) / 2 * z * 1.32 - 10 } else { font(z, 700); y = s.K.mid ? H * .47 + 230 : H * .4 + 500; line(chars.flat(), W / 2 - g.measureText(parts.join('')).width / 2, y, z); y += z * .5 + 80 }
  if (s.note) { const a = io((u - .9) / .4) * f; g.save(); g.globalAlpha = a; font(42); const w = g.measureText(s.note).width + 56, l = side ? 124 : W / 2 - w / 2; g.strokeStyle = LIME; g.lineWidth = 3; box(l, y - 36, w, 72, 36); g.stroke(); text(s.note, l + w / 2, y + 2, 42, { c: LIME }); g.restore() } }
function render(t) { t = cl(t, 0, END - 1e-6); let n = SC.findIndex((s) => t < s.t0 + s.dur); if (n < 0) n = SC.length - 1; const s = SC[n], o = place(s)
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#050604'; g.fillRect(0, 0, W, H); glow(o.x, o.y, 760, .1)
  const one = (q, a) => { const o = place(q); if (a <= 0) return; g.save(); g.globalAlpha = a; g.translate(o.x, o.y); g.scale(o.z, o.z); q.K.draw(q, t - q.t0); g.restore() }
  const last = n === SC.length - 1; strands(n, t); one(s, last ? 1 : io((s.t0 + s.dur - t) / .3)); caption(s, t - s.t0)
  if (last) { const k = io((t - END + .35) / .35); g.fillStyle = `rgba(5,6,4,${k})`; g.fillRect(0, 0, W, H) } }

// ---- 声音：配乐循环铺满，动作配音效
const SOUND = { click: ['audio/sfx/fs_256116_Click-wav.mp3', .5], pop: ['audio/sfx/fs_328119_Pop-9.mp3', .28], ding: ['audio/sfx/fs_571513_Soft-Notifications-Bell-Ding-Dong-mp3.mp3', .3], ...(window.SOUNDS || {}) }
async function sound() { const SR = 48000, ctx = new OfflineAudioContext(2, Math.ceil(END * SR), SR), get = async (src) => { const r = await fetch('/asset?path=' + encodeURIComponent(src)); if (!r.ok) fail('找不到声音 ' + src); return ctx.decodeAudioData(await r.arrayBuffer()) }
  const mine = F.sounds === false ? {} : Object.fromEntries(Object.entries({ ...SOUND, ...(F.sounds || {}) }).map(([k, v]) => [k, Array.isArray(v) ? v : [v, .35]])), buf = {}
  const play = (b, t, v, loop) => { const q = ctx.createBufferSource(), a = ctx.createGain(); q.buffer = b; q.loop = !!loop; a.gain.value = v; q.connect(a).connect(ctx.destination); q.start(t); return a.gain }
  if (F.music) { const m = play(await get(F.music), 0, 0, true), v = .8 * (F.musicVolume ?? 1); m.setValueAtTime(0, 0); m.linearRampToValueAtTime(v, .3); m.setValueAtTime(v, Math.max(.4, END - 1.6)); m.linearRampToValueAtTime(0, END) }
  for (const s of SC) for (const [k, u] of s.cues) if (mine[k]) { buf[k] ??= await get(mine[k][0]); play(buf[k], s.t0 + u, mine[k][1]) }
  const o = await ctx.startRendering(); let peak = 0, sum = 0; for (let c = 0; c < 2; c++) for (const v of o.getChannelData(c)) { peak = Math.max(peak, Math.abs(v)); sum += v * v }
  if (peak) { const k = Math.min(.16 / Math.sqrt(sum / o.length / 2), .89 / peak); for (let c = 0; c < 2; c++) { const d = o.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k } } o.silent = !peak; return o }

async function exportMp4(step = () => {}) { const boom = (e) => { bad = e }; let bad, avcC; const video = [], keys = [], n = Math.round(END * FPS), bytes = (c) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); return b }
  let conf; for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) { const q = { codec, width: W, height: H, bitrate: 12e6, framerate: FPS, avc: { format: 'avc' } }; if ((await VideoEncoder.isConfigSupported(q)).supported) { conf = q; break } } if (!conf) throw new Error('这个浏览器不能编码 H.264，请换正式版 Chrome')
  const ve = new VideoEncoder({ output: (c, m) => { if (m?.decoderConfig?.description) avcC = new Uint8Array(m.decoderConfig.description.slice(0)); if (c.type === 'key') keys.push(video.length + 1); video.push(bytes(c)) }, error: boom }); ve.configure(conf)
  for (let i = 0; i < n; i++) { if (bad) throw bad; render(i / FPS); const f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / FPS), duration: 33333 }); ve.encode(f, { keyFrame: i % 60 === 0 }); f.close(); while (ve.encodeQueueSize > 3) await new Promise((r) => setTimeout(r, 4)); if (i % 15 === 0) step(i / n) } await ve.flush()
  let audio = null; if (!MIX.silent) { const base = { sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 }, aac = { ...base, codec: 'mp4a.40.2' }, ok = (await AudioEncoder.isConfigSupported(aac)).supported, chunks = []; let config
    const ae = new AudioEncoder({ output: (c, m) => { if (m?.decoderConfig?.description) config = new Uint8Array(m.decoderConfig.description.slice(0)); chunks.push(bytes(c)) }, error: boom }); ae.configure(ok ? aac : { ...base, codec: 'opus' })
    for (let i = 0; i < MIX.length; i += 4800) { const k = Math.min(4800, MIX.length - i), d = new Float32Array(k * 2); d.set(MIX.getChannelData(0).subarray(i, i + k)); d.set(MIX.getChannelData(1).subarray(i, i + k), k); const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(i / .048), data: d }); ae.encode(a); a.close() } await ae.flush()
    audio = { codec: ok ? 'aac' : 'opus', chunks, config, rate: 48000, frame: ok ? 1024 : 960, delay: 0 } } if (bad) throw bad
  step(1); return { blob: makeMp4({ W, H, fps: FPS, avcC, video, keys, audio }), info: { width: W, height: H, seconds: END, frames: video.length, video: conf.codec, audio: audio?.codec || '没有声音' } } }

window.ready = (async () => { await build(); MIX = await sound(); render(+Q.get('t') || 0)
  const bar = $('bar'), now = (t) => { $('now').textContent = `${t.toFixed(1)} / ${END.toFixed(1)} 秒`; bar.value = t }; bar.max = END; now(+Q.get('t') || 0); let live; const stop = () => { live?.src.stop(); live?.ac.close(); live = null; $('play').textContent = '播放' }
  bar.oninput = () => { stop(); render(+bar.value); now(+bar.value) }; $('play').onclick = () => { if (live) return stop(); const ac = new AudioContext(), src = ac.createBufferSource(), from = +bar.value >= END - .1 ? 0 : +bar.value; src.buffer = MIX; src.connect(ac.destination); src.start(0, from); live = { ac, src }; $('play').textContent = '停'
    const run = () => { if (live?.ac !== ac) return; const t = from + ac.currentTime; if (t >= END) return stop(); render(t); now(t); requestAnimationFrame(run) }; run() }
  $('save').onclick = async () => { stop(); $('save').disabled = true; try { const { blob } = await exportMp4((k) => { $('save').textContent = Math.round(k * 100) + '%' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (F.title || '短片') + '.mp4'; a.click() } catch (e) { alert(e.message) } $('save').disabled = false; $('save').textContent = '导出 MP4' }
  return { seconds: END, scenes: SC.map((s) => [s.type, +s.t0.toFixed(2), +s.dur.toFixed(2)]) } })()
window.ready.catch((e) => { document.body.innerHTML = '<p style="padding:40px;font-size:20px"></p>'; document.body.firstChild.textContent = e.message })
