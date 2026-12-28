"""Reads lines aloud with Qwen3-TTS on Apple silicon. `ooomni voice` runs this; it is not meant to be run by hand.

stdin: {"model": path or repo, "items": [{"out", "text", "lang", "audio"?, "said"?, "speaker"?, "style"?}]}
stdout: one JSON object per finished line. Other output of the libraries goes to stderr.
"""
import json
import os
import re
import sys
import wave

import numpy as np

SR = 24000


def trim(a, pad=0.04):
    """Cut the silence at both ends, so the pauses in the script are the only pauses."""
    n = int(SR * 0.01)
    frames = np.sqrt((a[: len(a) // n * n].reshape(-1, n) ** 2).mean(axis=1)) if len(a) >= n else np.zeros(0)
    loud = np.flatnonzero(frames > max(0.004, frames.max(initial=0) * 0.02))
    if not len(loud):
        return a
    a = a[max(0, loud[0] * n - int(pad * SR)): (loud[-1] + 1) * n + int(pad * 2 * SR)].copy()
    f = min(int(SR * 0.008), len(a) // 2)
    if f:
        a[:f] *= np.linspace(0, 1, f)
        a[-f:] *= np.linspace(1, 0, f)
    return a


def even(a):
    """Every line equally loud."""
    voiced = a[np.abs(a) > 0.01]
    return a * min(0.09 / np.sqrt((voiced ** 2).mean()), 0.95 / np.abs(a).max()) if len(voiced) else a


def odd_pace(a, text):
    """Far too fast or slow mostly means words were dropped or dragged. Only judged for Chinese."""
    chars = len(re.findall(r'[\u3400-\u9fff]', text))
    if chars < 5 or chars < len(re.sub(r'\W', '', text)) * 0.7:
        return False
    return not 3.4 < chars / (len(a) / SR) < 8


def main():
    job = json.load(sys.stdin)
    out = os.fdopen(os.dup(1), 'w', encoding='utf8')
    os.dup2(2, 1)
    from mlx_audio.tts.utils import load_model

    model = load_model(job['model'])
    for item in job['items']:
        if item.get('audio'):
            how = {'ref_audio': item['audio'], 'ref_text': item['said']}
        else:
            how = {'voice': item['speaker'], 'instruct': item.get('style') or None}
        for _ in range(3):
            parts = model.generate(text=item['text'], lang_code=item['lang'], temperature=0.75, top_p=0.9, **how)
            a = even(trim(np.concatenate([np.array(p.audio, dtype=np.float32).reshape(-1) for p in parts])))
            odd = odd_pace(a, item['text'])
            if not odd:
                break
        half = item['out'] + '.part'
        with wave.open(half, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((np.clip(a, -1, 1) * 32767).astype('<i2').tobytes())
        os.replace(half, item['out'])
        print(json.dumps({'out': item['out'], 'seconds': round(len(a) / SR, 2), 'odd': bool(odd)}), file=out, flush=True)


main()
