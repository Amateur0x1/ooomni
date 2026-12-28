// Qwen3-TTS on this computer: where it is, how to get it, how to run it.
// ~/.config/ooomni/voice.json remembers it, because models belong to the computer and not to the content folder.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CMD, CONFIG, readJson } from '../workspace.mjs';
import { langOf } from './script.mjs';

const FILE = path.join(path.dirname(CONFIG), 'voice.json');
const SPEAK = fileURLToPath(new URL('./speak.py', import.meta.url));
const ENV_DIR = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'ooomni', 'voice');
const PACKAGE = 'mlx-audio==0.6.10';
// Two grades of the same 1.7B model. 16bit is the original; 8bit is compressed, smaller and quicker.
export const QUALITY = { '8bit': { suffix: '8bit', size: '约 3.1 GB' }, '16bit': { suffix: 'bf16', size: '约 4.5 GB' } };
const TYPE = { clone: 'Base', preset: 'CustomVoice' };
const repoOf = (kind, quality) => `mlx-community/Qwen3-TTS-12Hz-1.7B-${TYPE[kind]}-${QUALITY[quality].suffix}`;
const LABEL = { clone: '克隆', preset: '自带音色' };

export const supported = () => process.platform === 'darwin' && process.arch === 'arm64';
const needMac = () => {
  if (!supported()) throw new Error('现在只支持苹果芯片（M 系列）的 Mac');
};
const has = (bin) => spawnSync('which', [bin]).status === 0;
const run = (bin, args, env) => {
  const r = spawnSync(bin, args, { stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error(`没有成功：${bin} ${args.slice(0, 4).join(' ')} …`);
};

/** A folder with the weights really in it: a download that stopped halfway has the small files only. */
const complete = (dir) => {
  try {
    return fs.existsSync(path.join(dir, 'config.json')) && fs.readdirSync(dir).some((f) => f.endsWith('.safetensors') && fs.existsSync(path.join(dir, f)));
  } catch {
    return false;
  }
};

/** { python, quality, models: { clone, preset } } for the grade in use, or for the one asked about */
export function engine(wanted) {
  const saved = readJson(FILE) || {};
  const quality = wanted || (Object.hasOwn(QUALITY, saved.quality ?? '') ? saved.quality : '8bit');
  const python = saved.python && fs.existsSync(saved.python) ? saved.python : '';
  const models = Object.fromEntries(Object.keys(TYPE).map((k) => {
    const dir = saved.models?.[`${k}-${quality}`];
    return [k, dir && complete(dir) ? dir : ''];
  }));
  return { python, quality, models };
}

/**
 * Does the user want the AI to read at all? Until they say so, it is on when something is installed.
 * off is only true when they turned it off themselves.
 */
export function aiVoice() {
  const { speak } = readJson(FILE) || {};
  return { on: typeof speak === 'boolean' ? speak : Boolean(engine().python), off: speak === false };
}
export const setAiVoice = (on) => remember({ speak: Boolean(on) });

export const useQuality = (quality) => remember({ quality });

const remember = (patch) => {
  const saved = readJson(FILE) || {};
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, `${JSON.stringify({ ...saved, ...patch, models: { ...saved.models, ...patch.models } }, null, 2)}\n`);
};

/** Use what is already on this computer. */
export function useExisting({ python, model, presetModel }) {
  if (python) {
    const bin = path.resolve(python);
    if (spawnSync(bin, ['-c', 'import mlx_audio']).status !== 0) throw new Error(`这个 Python 里没有 mlx-audio：${bin}`);
    remember({ python: bin });
  }
  for (const [kind, dir] of [['clone', model], ['preset', presetModel]]) {
    if (!dir) continue;
    const full = path.resolve(dir);
    if (!complete(full)) throw new Error(`这里没有完整的模型：${full}`);
    const config = readJson(path.join(full, 'config.json')) || {};
    const type = config.tts_model_type || 'base';
    if (type !== (kind === 'clone' ? 'base' : 'custom_voice')) throw new Error(`这个模型不能用来做${LABEL[kind]}：${full}`);
    const quality = { 8: '8bit', 16: '16bit' }[config.quantization?.bits ?? 16];
    if (!quality) throw new Error(`只用 8bit 和 16bit 的模型，这个是 ${config.quantization.bits}bit：${full}`);
    remember({ quality, models: { [`${kind}-${quality}`]: full } });
  }
}

/** What still has to be downloaded for these kinds. */
export function todo(kinds, quality) {
  const e = engine(quality);
  return [...(e.python ? [] : ['运行环境，几百 MB']), ...kinds.filter((k) => !e.models[k]).map((k) => `${LABEL[k]}模型 ${repoOf(k, e.quality)}，${QUALITY[e.quality].size}`)];
}

/** ModelScope has the same files and is much faster in mainland China. Goes on where it stopped; every big file is checked. */
async function fromModelScope(repo, dir) {
  const base = `https://modelscope.cn/api/v1/models/${repo}/repo`;
  const list = (await (await fetch(`${base}/files?Recursive=true`, { signal: AbortSignal.timeout(30_000) })).json()).Data?.Files?.filter((f) => f.Type === 'blob');
  if (!list?.length) throw new Error(`ModelScope 上没有找到 ${repo}`);
  const sum = async (file) => {
    const hash = createHash('sha256');
    for await (const part of fs.createReadStream(file)) hash.update(part);
    return hash.digest('hex');
  };
  for (const f of list) {
    const to = path.join(dir, f.Path);
    if (!to.startsWith(dir + path.sep)) throw new Error(`文件名不对：${f.Path}`);
    if (fs.statSync(to, { throwIfNoEntry: false })?.size === f.Size) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    const half = `${to}.part`;
    console.log(`${f.Path}\t${(f.Size / 1e6).toFixed(1)} MB`);
    if ((fs.statSync(half, { throwIfNoEntry: false })?.size ?? -1) !== f.Size) run('curl', ['-fL', '-C', '-', '--retry', '8', '--retry-all-errors', '--speed-limit', '10000', '--speed-time', '30', '-o', half, `${base}?${new URLSearchParams({ Revision: 'master', FilePath: f.Path })}`]);
    if (f.Sha256 && (await sum(half)) !== f.Sha256) {
      fs.rmSync(half);
      throw new Error(`下载的文件不完整：${f.Path}。再运行一次`);
    }
    fs.renameSync(half, to);
  }
}

export async function install(kinds, quality, from = 'hf') {
  needMac();
  let { python } = engine();
  if (!python) {
    const env = path.join(ENV_DIR, '.venv');
    python = path.join(env, 'bin', 'python');
    if (has('uv')) {
      if (!fs.existsSync(python)) run('uv', ['venv', '--python', '3.12', env]);
      run('uv', ['pip', 'install', '--python', python, PACKAGE]);
    } else {
      const base = ['python3.13', 'python3.12', 'python3.11', 'python3'].find((p) => spawnSync(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 11))']).status === 0);
      if (!base) throw new Error('要 Python 3.11 或更新。先装 uv（https://docs.astral.sh/uv）或新一点的 Python');
      if (!fs.existsSync(python)) run(base, ['-m', 'venv', env]);
      run(python, ['-m', 'pip', 'install', PACKAGE]);
    }
    remember({ python });
  }
  for (const kind of kinds) {
    if (engine(quality).models[kind]) continue;
    const repo = repoOf(kind, quality);
    const dir = path.join(ENV_DIR, 'models', path.basename(repo));
    if (from === 'modelscope') await fromModelScope(repo, dir);
    else run(python, ['-c', 'import sys; from huggingface_hub import snapshot_download as d; d(sys.argv[1], local_dir=sys.argv[2])', repo, dir]);
    remember({ models: { [`${kind}-${quality}`]: dir } });
  }
}

export function needEngine(kind) {
  needMac();
  const e = engine();
  if (!e.python || !e.models[kind]) throw new Error(`还没装好${LABEL[kind]}要用的 Qwen（${e.quality}）。先看要下载多少：${CMD} voice setup${kind === 'preset' ? ' --preset' : ''}`);
  return { python: e.python, model: e.models[kind] };
}

/** Read lines with a voice: items are { file, text }. */
export function speak(voice, items, onLine = () => {}) {
  const { python, model } = needEngine(voice.kind);
  const how = voice.kind === 'clone' ? { audio: voice.sample, said: voice.said } : { speaker: voice.speaker, style: voice.style || '' };
  const job = { model, items: items.map((i) => ({ out: i.file, text: i.text, lang: langOf(i.text), ...how })) };
  return new Promise((resolve, reject) => {
    const child = spawn('caffeinate', ['-i', python, SPEAK], { env: { ...process.env, HF_HUB_OFFLINE: '1', PYTHONDONTWRITEBYTECODE: '1' } });
    let rest = '';
    let errors = '';
    let done = 0;
    child.stdout.setEncoding('utf8').on('data', (d) => {
      const lines = (rest + d).split('\n');
      rest = lines.pop();
      for (const l of lines.filter(Boolean)) onLine({ ...JSON.parse(l), ...items[done] }, ++done);
    });
    child.stderr.setEncoding('utf8').on('data', (d) => (errors = (errors + d).slice(-3000)));
    child.stdin.on('error', () => {}); // it died early; the exit code tells
    child.on('error', reject);
    child.on('close', (code) => (code === 0 && done === items.length ? resolve() : reject(new Error(`念到第 ${done + 1} 句停了，念好的都留着，再运行一次会接着念。\n${errors.trim().split('\n').slice(-6).join('\n')}`))));
    child.stdin.end(JSON.stringify(job));
  });
}

/** macOS comes with this converter, so ffmpeg is not needed. */
export function convert(from, to, kind) {
  needMac();
  const how = kind === 'wav' ? ['-f', 'WAVE', '-d', 'LEI16@24000', '-c', '1'] : ['-f', 'm4af', '-d', 'aac@48000', '-b', '128000'];
  const r = spawnSync('afconvert', [...how, from, to], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`转换不了这个声音文件：${from}\n${(r.stderr || '').trim()}`);
}

/** Speech recognition: a function that says what is heard in a file, or null when whisper-cli is not installed. */
export function listener() {
  const dir = path.join(os.homedir(), '.cache', 'whisper-cpp');
  let model = process.env.OOOMNI_WHISPER_MODEL;
  try {
    model ||= fs.readdirSync(dir).filter((f) => /^ggml-.*\.bin$/.test(f) && !f.includes('silero')).map((f) => path.join(dir, f)).sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
  } catch {
    // none downloaded
  }
  if (!model || !has('whisper-cli')) return null;
  return (file) => {
    const r = spawnSync('whisper-cli', ['-m', model, '-l', 'auto', '-np', '-nt', '--prompt', '以下是普通话的句子。', file], { encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) throw new Error(`听写没有成功：${(r.stderr || '').trim().split('\n').slice(-3).join('\n')}`);
    return r.stdout.trim();
  };
}
