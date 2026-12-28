// The voices of a content folder: voices/<name>/voice.json, and for a cloned one its sample.wav.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readJson } from '../workspace.mjs';
import { openVoiceover } from './voiceover.mjs';
import { readWav, secondsOf } from './wav.mjs';

/** The voices that come with Qwen3-TTS CustomVoice. */
export const PRESETS = {
  vivian: '年轻女声，明亮，中文',
  serena: '年轻女声，温柔，中文',
  uncle_fu: '成熟男声，低沉，中文',
  dylan: '年轻男声，北京话',
  eric: '男声，四川话',
  ryan: '男声，有力，英文',
  aiden: '男声，阳光，英文',
  ono_anna: '女声，轻快，日文',
  sohee: '女声，温暖，韩文',
};
const SAMPLE = [5, 30];

export const checkName = (name) => {
  const s = String(name ?? '').trim();
  if (!s || s.length > 40 || s.startsWith('.') || /[\\/:*?"<>|\u0000-\u001f]/.test(s)) throw new Error('音色的名字写短一点，不能带 / : * ? 这类符号');
  return s;
};

export function createVoices(root) {
  const dir = path.join(root, 'voices');
  const read = (name) => {
    const v = readJson(path.join(dir, name, 'voice.json'));
    if (!v || !['clone', 'preset'].includes(v.kind)) return null;
    const file = (f) => (fs.existsSync(path.join(dir, name, f)) ? path.join(dir, name, f) : '');
    return { ...v, name, account: v.account || '', sample: file('sample.wav'), preview: file('preview.wav') };
  };
  const list = () => {
    try {
      return fs.readdirSync(dir).filter((n) => !n.startsWith('.')).sort((a, b) => a.localeCompare(b, 'zh')).map(read).filter(Boolean);
    } catch {
      return [];
    }
  };
  const get = (name) => {
    const v = list().find((x) => x.name === name);
    if (!v) throw new Error(`没有音色「${name}」。${list().length ? `现有：${list().map((x) => x.name).join('、')}` : '音色库还是空的'}`);
    return v;
  };

  function add({ name, account = '', kind, wav, said, rights, speaker, style = '' }) {
    const id = checkName(name);
    const to = path.join(dir, id);
    if (fs.existsSync(to)) throw new Error(`已经有音色「${id}」了，换个名字`);
    const record = { kind, ...(account && { account }), added: new Date().toISOString().slice(0, 10) };
    if (kind === 'clone') {
      if (!['own', 'allowed'].includes(rights)) throw new Error('只能克隆本人的声音，或者本人同意过的声音');
      if (!said?.trim()) throw new Error('要有录音里说的原话，一个字都不差');
      const s = secondsOf(readWav(wav));
      if (s < SAMPLE[0] || s > SAMPLE[1]) throw new Error(`录音 ${s.toFixed(1)} 秒，要 ${SAMPLE[0]} 到 ${SAMPLE[1]} 秒，10 到 20 秒最好`);
      Object.assign(record, { said: said.trim(), rights, seconds: Math.round(s * 10) / 10 });
    } else {
      if (!Object.hasOwn(PRESETS, speaker)) throw new Error(`没有这个自带音色。可选：${Object.keys(PRESETS).join('、')}`);
      Object.assign(record, { speaker, ...(style.trim() && { style: style.trim() }) });
    }
    fs.mkdirSync(to, { recursive: true });
    if (kind === 'clone') fs.copyFileSync(wav, path.join(to, 'sample.wav'));
    fs.writeFileSync(path.join(to, 'voice.json'), `${JSON.stringify(record, null, 2)}\n`);
    return read(id);
  }

  /**
   * Posts that use the voice follow a new name.
   * @param {string} name
   * @param {{ to?: string, account?: string, said?: string, style?: string }} change
   */
  function edit(name, { to, account, said, style }) {
    const v = get(name);
    const file = path.join(dir, name, 'voice.json');
    const record = readJson(file);
    if (account !== undefined) {
      if (account) record.account = account;
      else delete record.account;
    }
    if (said !== undefined && v.kind === 'clone') {
      if (!said.trim()) throw new Error('要有录音里说的原话，一个字都不差');
      record.said = said.trim();
    }
    if (style !== undefined && v.kind === 'preset') {
      if (style.trim()) record.style = style.trim();
      else delete record.style;
    }
    const id = to === undefined ? name : checkName(to);
    // On a Mac "Ab" and "ab" are the same folder, so changing only the case is not a clash
    if (id !== name && fs.existsSync(path.join(dir, id)) && id.toLowerCase() !== name.toLowerCase()) throw new Error(`已经有音色「${id}」了，换个名字`);
    if (record.said !== v.said || (record.style || '') !== (v.style || '')) fs.rmSync(path.join(dir, name, 'preview.wav'), { force: true });
    fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
    if (id !== name) {
      fs.renameSync(path.join(dir, name), path.join(dir, id));
      for (const vo of overs()) vo.renameVoice(name, id);
    }
    return read(id);
  }

  /** Kept in voices/.trash, so a mistake can be undone by hand. */
  function remove(name) {
    get(name);
    const to = path.join(dir, '.trash', `${name} ${new Date().toISOString().slice(0, 19).replace(/:/g, '')}`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(path.join(dir, name), to);
    return to;
  }

  const folders = (d) => {
    try {
      return fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory() && !x.name.startsWith('.')).map((x) => x.name);
    } catch {
      return [];
    }
  };
  /** Every voice-over in the content folder. */
  const overs = () => folders(path.join(root, 'media')).flatMap((account) => {
    const posts = path.join(root, 'media', account, 'posts');
    return folders(posts).map((post) => ({ account, post, ...openVoiceover(path.join(posts, post)) }));
  }).filter((vo) => vo.state().voice);
  /** { <voice>: [{ account, post }] } */
  const used = () => overs().reduce((all, vo) => ({ ...all, [vo.state().voice]: [...(all[vo.state().voice] || []), { account: vo.account, post: vo.post }] }), {});

  return { dir, list, get, add, edit, remove, used, forAccount: (account) => list().filter((v) => !v.account || v.account === account) };
}

/** Changes when the voice or the model would sound different, so lines read with the old one are not mixed in. */
export const signature = (v, model = '') => createHash('sha1').update(`${path.basename(model)}\n`).update(v.kind === 'clone' ? Buffer.concat([fs.readFileSync(v.sample), Buffer.from(v.said)]) : `${v.speaker}\n${v.style || ''}`).digest('hex').slice(0, 12);

/** What a voice says when it is tried. */
export const TRY = '你好，这是我的声音。今天想跟你聊聊，最近在做的一件小事。';
