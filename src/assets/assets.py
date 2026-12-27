#!/usr/bin/env python3
"""ooomni assets: the content folder's catalog, one tagged record per file, in $OOOMNI_HOME/catalog.json.
Run through `ooomni assets <cmd>`.

  ooomni assets scan [dir…]            add new files, re-measure changed ones (default: audio/sfx audio/bgm images videos media/*/assets)
  ooomni assets find [words…] [--account kitchen|public] [--kind sfx] [--tag 翻页 …] [--license CC0] [--max-dur 2] [--min-dur 0] [--untagged]
  ooomni assets show <path>            one record, everything in it
  ooomni assets tag <path> +a +b -c    add / remove tags        (path: relative to the content folder, or a unique name fragment)
  ooomni assets set <path> <field> <value>   title, use, mood, note, credit, license… (lists: comma separated)
  ooomni assets apply <file.json>      bulk edits: {"<path>": {"tags": [...], "title": "...", ...}, …}
  ooomni assets used <path> <post>     record that a post used it (e.g. travel/M03)
  ooomni assets todo                   files with no tags yet

Records are keyed by the path relative to the content folder, carry a sha1 so a moved or renamed file keeps its tags
(scan moves the record), measured facts (duration, size, alpha…), the source (Freesound id with its title,
author, license and the uploader's own tags, or 'synth', or 'ai-sticker'…), and the tags people and Claude
gave it. Names are never trusted alone: tags come from the source's metadata and from looking/listening.
"""
import argparse, hashlib, html, json, re, struct, sys, time, urllib.request, wave
from datetime import date
from pathlib import Path

import os
if not os.environ.get('OOOMNI_HOME'): sys.exit('Run this through `ooomni assets`, or set OOOMNI_HOME')
OMNI = Path(os.environ['OOOMNI_HOME'])
CATALOG = OMNI / 'catalog.json'
AUDIO = {'.mp3', '.wav', '.m4a', '.ogg', '.flac', '.aiff'}
IMAGE = {'.png', '.jpg', '.jpeg', '.webp'}
VIDEO = {'.mp4', '.mov', '.m4v', '.webm'}
FIELDS_LIST = {'tags', 'use', 'mood', 'used_in'}

def load():
    try: return json.loads(CATALOG.read_text())
    except (OSError, ValueError): return {'version': 1, 'assets': {}}
def save(cat):
    cat['assets'] = dict(sorted(cat['assets'].items()))
    tmp = CATALOG.with_suffix('.json.tmp'); tmp.write_text(json.dumps(cat, ensure_ascii=False, indent=1)); tmp.replace(CATALOG)

def sha1(p):
    h = hashlib.sha1()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()

# ---- measuring, without ffmpeg ------------------------------------------------------------
MP3_RATES = {1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]}
MP3_SR = {3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000]}
def mp3_info(p):
    d = p.read_bytes(); i = 0
    if d[:3] == b'ID3': i = 10 + ((d[6] & 127) << 21 | (d[7] & 127) << 14 | (d[8] & 127) << 7 | (d[9] & 127))
    frames = samples = 0; sr = ch = None; kbps = []
    while i + 4 <= len(d):
        h = int.from_bytes(d[i:i + 4], 'big')
        if h >> 21 != 0x7FF: i += 1; continue
        ver, layer, bri, sri, pad = (h >> 19) & 3, (h >> 17) & 3, (h >> 12) & 15, (h >> 10) & 3, (h >> 9) & 1
        if ver == 1 or layer != 1 or bri in (0, 15) or sri == 3: i += 1; continue
        rate = MP3_SR[ver][sri]; br = MP3_RATES[1 if ver == 3 else 2][bri] * 1000
        spf = 1152 if ver == 3 else 576; n = (144 if ver == 3 else 72) * br // rate + pad
        if n < 4: i += 1; continue
        sr = rate; ch = 1 if ((h >> 6) & 3) == 3 else 2; frames += 1; samples += spf; kbps.append(br // 1000); i += n
    return {'duration': round(samples / sr, 2) if sr else None, 'sample_rate': sr, 'channels': ch, 'kbps': round(sum(kbps) / len(kbps)) if kbps else None}
def wav_info(p):
    with wave.open(str(p)) as w: return {'duration': round(w.getnframes() / w.getframerate(), 2), 'sample_rate': w.getframerate(), 'channels': w.getnchannels()}
def image_info(p):
    try:
        from PIL import Image
        with Image.open(p) as im:
            info = {'width': im.width, 'height': im.height, 'alpha': im.mode in ('RGBA', 'LA', 'P') and 'A' in im.getbands() or 'transparency' in im.info}
            small = im.convert('RGB').resize((32, 32)); px = list(small.getdata())
            r, g, b = (sum(c[k] for c in px) // len(px) for k in range(3)); info['mean_color'] = '#%02x%02x%02x' % (r, g, b)
            return info
    except Exception as e: return {'error': repr(e)}
def measure(p):
    ext = p.suffix.lower()
    try:
        if ext == '.mp3': return mp3_info(p)
        if ext == '.wav': return wav_info(p)
        if ext in IMAGE: return image_info(p)
    except Exception as e: return {'error': repr(e)}
    return {}

def kind_of(rel, ext):
    s = rel.as_posix()
    if s.startswith('audio/sfx/'): return 'sfx'
    if s.startswith('audio/bgm/'): return 'bgm'
    if ext in AUDIO: return 'audio'
    if ext in IMAGE: return 'sticker' if '/gen/' in s and ext == '.png' else 'image'
    if ext in VIDEO: return 'video'
    return 'other'

# ---- sources --------------------------------------------------------------------------------
UA = {'User-Agent': 'Mozilla/5.0 ooomni-asset-catalog'}
def freesound_meta(fid):
    """The sound's own page: title, author, the uploader's tags, license, duration."""
    s = urllib.request.urlopen(urllib.request.Request(f'https://freesound.org/s/{fid}/', headers=UA), timeout=40).read().decode('utf-8', 'ignore')
    m = re.search(r'<meta property="og:title" content="([^"]*)"', s); title = html.unescape(m.group(1)) if m else ''
    author = title.rsplit(' by ', 1)[1] if ' by ' in title else None; title = title.rsplit(' by ', 1)[0]
    lic = re.search(r'creativecommons\.org/(publicdomain/zero|licenses/by-nc|licenses/by)/([\d.]+)/', s)
    licname = {'publicdomain/zero': 'CC0', 'licenses/by': 'CC BY', 'licenses/by-nc': 'CC BY-NC'}.get(lic.group(1)) + ' ' + lic.group(2) if lic else None
    dur = re.search(r'data-duration="([\d.]+)"', s)
    tags = list(dict.fromkeys(html.unescape(t) for t in re.findall(r'href="/browse/tags/([^/"]+)/"', s)))
    return {'site': 'freesound', 'id': fid, 'url': f'https://freesound.org/s/{fid}/', 'title': title, 'author': author,
            'license': licname, 'duration': float(dur.group(1)) if dur else None, 'source_tags': tags}

def source_of(p):
    m = re.match(r'fs_(\d+)_', p.name)
    if m: return {'site': 'freesound', 'id': m.group(1), 'url': f'https://freesound.org/s/{m.group(1)}/'}
    if p.name.startswith('synth_'): return {'site': 'synth', 'license': '原创（sound skill synth.py 合成）'}
    if '/gen/' in p.as_posix(): return {'site': 'ai-sticker', 'license': '原创（AI 生成，见 popup-book-film skill）'}
    return {}

# ---- commands -------------------------------------------------------------------------------
def resolve(cat, key):
    if key in cat['assets']: return key
    hits = [k for k in cat['assets'] if key in k]
    if len(hits) == 1: return hits[0]
    sys.exit(f'{"no" if not hits else len(hits)} match{"" if not hits else "es"} for {key!r}' + ('' if not hits else ': ' + ', '.join(hits[:8])))

def scan(a):
    cat = load(); A = cat['assets']; by_sha = {r.get('sha1'): k for k, r in A.items()}
    dirs = [OMNI / d for d in (a.dirs or ['audio/sfx', 'audio/bgm', 'images', 'videos'] + sorted(p.relative_to(OMNI).as_posix() for p in OMNI.glob('media/*/assets')))]; seen = 0; new = moved = 0
    for d in dirs:
        for p in sorted(d.rglob('*')):
            ext = p.suffix.lower()
            if not p.is_file() or ext not in AUDIO | IMAGE | VIDEO: continue
            rel = p.relative_to(OMNI).as_posix(); st = p.stat(); seen += 1
            r = A.get(rel)
            if r: r.pop('missing', None)  # it is back
            if r and r.get('bytes') == st.st_size and r.get('mtime') == int(st.st_mtime): continue
            h = sha1(p)
            if not r and h in by_sha and not (OMNI / by_sha[h]).exists():  # moved or renamed: keep its tags
                r = A.pop(by_sha[h]); moved += 1
            if not r:
                r = {'kind': kind_of(Path(rel), ext), 'title': '', 'tags': [], 'use': [], 'mood': [], 'used_in': [], 'note': '', 'added': date.today().isoformat()}
                new += 1
            r.update({'sha1': h, 'bytes': st.st_size, 'mtime': int(st.st_mtime), 'measured': measure(p)})
            src = r.get('source') or source_of(Path(rel))
            if src.get('site') == 'freesound' and 'license' not in src and not a.offline:
                try: src = freesound_meta(src['id']); time.sleep(.4)
                except Exception as e: print('  freesound', src['id'], 'not read:', e)
            r['source'] = src
            if src.get('license') and not r.get('license'): r['license'] = src['license']
            if src.get('author') and r.get('license', '').startswith('CC BY'): r['credit'] = f"{src.get('title')} by {src['author']} ({src['url']}), {r['license']}"
            A[rel] = r
    for k in [k for k in A if not (OMNI / k).exists()]:
        A[k]['missing'] = True
    save(cat); print(f'{seen} files, {new} new, {moved} moved; {sum(1 for r in A.values() if not r["tags"])} untagged. {CATALOG}')

def owner(k, r):
    # '' = public. The record wins; else a file in media/<account>/assets belongs to that account (Studio: owner.mjs)
    if r.get('account'): return '' if r['account'] == 'public' else r['account']
    m = re.match(r'media/([^/]+)/assets/', k); return m.group(1) if m else ''

def line(k, r):
    m = r.get('measured', {}); d = f"{m['duration']}s" if m.get('duration') else (f"{m['width']}x{m['height']}" if m.get('width') else '')
    return f"{k}\t{r.get('title') or '-'}\t{d}\t{r.get('license', '')}\t{' '.join(r.get('tags', []))}" + (f'\tonly {owner(k, r)}' if owner(k, r) else '')

def find(a):
    A = load()['assets']; out = []
    for k, r in A.items():
        if r.get('missing'): continue
        if a.account and owner(k, r) not in ('', a.account): continue
        if a.kind and r.get('kind') != a.kind: continue
        if a.untagged and r.get('tags'): continue
        if a.tag and not all(t in r.get('tags', []) + r.get('use', []) + r.get('mood', []) for t in a.tag): continue
        if a.license and not (r.get('license') or '').upper().startswith(a.license.upper()): continue
        dur = r.get('measured', {}).get('duration')
        if a.max_dur is not None and (dur is None or dur > a.max_dur): continue
        if a.min_dur is not None and (dur is None or dur < a.min_dur): continue
        hay = ' '.join([k, r.get('title', ''), r.get('note', ''), ' '.join(r.get('tags', []) + r.get('use', []) + r.get('mood', [])),
                        r.get('source', {}).get('title', ''), ' '.join(r.get('source', {}).get('source_tags', []))]).lower()
        if all(w.lower() in hay for w in a.words): out.append((k, r))
    for k, r in out: print(line(k, r))
    print(f'({len(out)})')

def show(a):
    cat = load(); k = resolve(cat, a.path); print(k); print(json.dumps(cat['assets'][k], ensure_ascii=False, indent=1))

def tag(a):
    cat = load(); k = resolve(cat, a.path); t = cat['assets'][k]['tags']
    for op in a.ops:
        if op.startswith('-'): t[:] = [x for x in t if x != op[1:]]
        else:
            v = op.lstrip('+')
            if v not in t: t.append(v)
    save(cat); print(line(k, cat['assets'][k]))

def setf(a):
    cat = load(); k = resolve(cat, a.path); r = cat['assets'][k]
    r[a.field] = [v.strip() for v in a.value.split(',') if v.strip()] if a.field in FIELDS_LIST else a.value
    save(cat); print(line(k, r))

def apply(a):
    cat = load(); edits = json.loads(Path(a.file).read_text()); n = 0
    for key, ch in edits.items():
        k = resolve(cat, key); r = cat['assets'][k]
        for f, v in ch.items():
            if f in FIELDS_LIST and isinstance(v, list): r[f] = list(dict.fromkeys(v))
            else: r[f] = v
        r['tagged'] = date.today().isoformat(); n += 1
    save(cat); print(n, 'records updated')

def used(a):
    cat = load(); k = resolve(cat, a.path); u = cat['assets'][k].setdefault('used_in', [])
    if a.post not in u: u.append(a.post)
    save(cat); print(line(k, cat['assets'][k]))

ap = argparse.ArgumentParser(prog=os.environ.get('OOOMNI_COMMAND', 'ooomni') + ' assets', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); sp = ap.add_subparsers(dest='cmd', required=True)
p = sp.add_parser('scan'); p.add_argument('dirs', nargs='*'); p.add_argument('--offline', action='store_true'); p.set_defaults(f=scan)
p = sp.add_parser('find'); p.add_argument('words', nargs='*'); p.add_argument('--account'); p.add_argument('--kind'); p.add_argument('--tag', action='append')
p.add_argument('--license'); p.add_argument('--max-dur', type=float); p.add_argument('--min-dur', type=float); p.add_argument('--untagged', action='store_true'); p.set_defaults(f=find)
p = sp.add_parser('todo'); p.set_defaults(f=lambda a: find(argparse.Namespace(words=[], account=None, kind=None, tag=None, license=None, max_dur=None, min_dur=None, untagged=True)))
p = sp.add_parser('show'); p.add_argument('path'); p.set_defaults(f=show)
p = sp.add_parser('tag'); p.add_argument('path'); p.add_argument('ops', nargs='+'); p.set_defaults(f=tag)
p = sp.add_parser('set'); p.add_argument('path'); p.add_argument('field', choices=['title', 'tags', 'use', 'mood', 'note', 'credit', 'license', 'account', 'used_in']); p.add_argument('value'); p.set_defaults(f=setf)
p = sp.add_parser('apply'); p.add_argument('file'); p.set_defaults(f=apply)
p = sp.add_parser('used'); p.add_argument('path'); p.add_argument('post'); p.set_defaults(f=used)
a = ap.parse_args(); a.f(a)
