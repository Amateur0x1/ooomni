import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { HELP, printPage, unknownMessage } from '../help.mjs';
import { aiVoice, convert, engine, install, listener, needEngine, QUALITY, speak, supported, todo, useExisting, useQuality } from '../voice/engine.mjs';
import { createVoices, PRESETS, signature, TRY } from '../voice/library.mjs';
import { compare } from '../voice/script.mjs';
import { MARKS, openVoiceover } from '../voice/voiceover.mjs';
import { readWav } from '../voice/wav.mjs';
import { accountIds, CMD, home, needAccount, short } from '../workspace.mjs';

const text = { type: 'string' };
const flag = { type: 'boolean' };
const OPTIONS = {
  account: { ...text, short: 'a' }, voice: { ...text, short: 'v' }, sample: text, name: text, said: text, 'said-file': text, rights: text, preset: text, style: text,
  python: text, model: text, 'preset-model': text, yes: flag, from: text, quality: { ...text, short: 'q' }, redo: text, marks: flag, clear: flag, json: flag,
};
export const ALLOWED = {
  setup: ['quality', 'preset', 'yes', 'from', 'python', 'model', 'preset-model'],
  list: ['account', 'json'],
  add: ['account', 'sample', 'said', 'said-file', 'rights', 'preset', 'style'],
  edit: ['name', 'account', 'said', 'style'],
  remove: [],
  try: [],
  say: ['account', 'voice', 'redo', 'marks'],
  marks: ['account', 'clear', 'json'],
  check: ['account', 'json'],
};

const OFF = `用户关掉了 AI 配音。请用户在 Studio 里自己录：作品 → 创作专区 → 口播 → 录音。想让 AI 念，先问用户，再运行 ${CMD} config ai-voice on`;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const describe = (v) => (v.kind === 'clone' ? `克隆，${v.rights === 'own' ? '本人' : '已获同意'}，样本 ${v.seconds} 秒` : `自带音色 ${v.speaker}（${PRESETS[v.speaker]}）${v.style ? `，${v.style}` : ''}`);

function findPost(root, post, account) {
  if (!/^[^/\\]+$/.test(post) || post.startsWith('.')) throw new Error('作品写文件夹的名字，例如 M07');
  const has = (id) => fs.existsSync(path.join(root, 'media', id, 'posts', post));
  const hits = (account ? [needAccount(account)] : accountIds()).filter(has);
  if (!hits.length) throw new Error(`没有作品 ${post} 的文件夹。运行 ${CMD} status 看有哪些`);
  if (hits.length > 1) throw new Error(`几个账号都有 ${post}，写明是哪个：-a <${hits.join(' | ')}>`);
  return { account: hits[0], dir: path.join(root, 'media', hits[0], 'posts', post) };
}

function chooseVoice(voices, account, wanted) {
  if (wanted) return voices.get(wanted);
  const own = voices.list().filter((v) => v.account === account);
  const all = own.length ? own : voices.forAccount(account);
  if (all.length === 1) return all[0];
  throw new Error(all.length ? `用哪个音色？-v "${all.map((v) => v.name).join('" 或 "')}"` : `音色库里还没有能用的，先加一个：${CMD} voice add --help`);
}

async function setup(o) {
  if (o.from && !['hf', 'modelscope'].includes(o.from)) throw new Error('--from 只有 hf 和 modelscope');
  if (o.quality && !Object.hasOwn(QUALITY, o.quality)) throw new Error('--quality 只有 8bit 和 16bit');
  useExisting({ python: o.python, model: o.model, presetModel: o['preset-model'] });
  const kinds = o.preset ? ['clone', 'preset'] : ['clone'];
  const quality = o.quality || engine().quality;
  const need = todo(kinds, quality);
  if (!need.length) {
    useQuality(quality);
    const e = engine();
    return console.log(`装好了，现在用 ${quality}\n- 运行环境：${short(e.python)}\n- 克隆：${short(e.models.clone)}\n- 自带音色：${e.models.preset ? short(e.models.preset) : `没装，要用再运行 ${CMD} voice setup --preset`}`);
  }
  console.log(`${o.yes ? '开始下载' : '要下载'}：\n${need.map((n) => `- ${n}`).join('\n')}`);
  if (!supported()) throw new Error('现在只支持苹果芯片（M 系列）的 Mac');
  if (!o.yes) return console.log(`\n现在什么都没有下载。用户同意后运行：${CMD} voice setup ${o.quality ? `--quality ${quality} ` : ''}${o.preset ? '--preset ' : ''}--yes。在中国大陆加上 --from modelscope，快很多。\n电脑上已经有的话，用 --python 和 --model 指给它，不用再下。`);
  await install(kinds, quality, o.from);
  useQuality(quality);
  console.log(`装好了，现在用 ${quality}`);
}

function add(voices, name, o) {
  const account = o.account ? needAccount(o.account) : '';
  if (Boolean(o.sample) === Boolean(o.preset)) throw new Error('--sample（克隆）和 --preset（自带音色）要写一个');
  if (o.preset) return voices.add({ name, account, kind: 'preset', speaker: o.preset, style: o.style });
  if (o.style) throw new Error('克隆的声音学的是样本里的语气，--style 只能配 --preset。想要别的语气，用那种语气再录一段');
  const said = o['said-file'] ? fs.readFileSync(o['said-file'], 'utf8') : o.said;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ooomni-voice-'));
  try {
    let wav = path.resolve(o.sample);
    if (!fs.existsSync(wav)) throw new Error(`没有这个文件：${o.sample}`);
    try {
      readWav(wav);
    } catch {
      convert(wav, path.join(tmp, 'sample.wav'), 'wav');
      wav = path.join(tmp, 'sample.wav');
    }
    return voices.add({ name, account, kind: 'clone', wav, said, rights: o.rights });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function share(vo) {
  for (const f of vo.soundFiles()) convert(vo.at(f), vo.at(f.replace(/\.wav$/, '.m4a')), 'm4a');
}

async function say(voices, post, o) {
  const vo = openVoiceover(post.dir);
  if (vo.source() === null) throw new Error(`还没有分句稿。写在 ${short(vo.at('script.txt'))}，一行念一次，写法见 ${CMD} voice say --help`);
  const { off } = aiVoice();
  if (off || (o.voice === undefined && !o.marks && o.redo === undefined && vo.plan('').every((l) => l.mine))) {
    if (off && (o.voice !== undefined || o.redo !== undefined)) throw new Error(OFF);
    if (o.marks && vo.built()) console.log(`按标记：删掉 ${vo.applyMarks(vo.built().sig, false).deleted} 句。要重念的，请用户自己重录`);
    if (!vo.rebuild()) {
      const left = vo.missing(vo.plan(vo.built()?.sig ?? '')).map((l) => l.n);
      throw new Error(`第 ${left.join('、')} 句还没有声音。${OFF}`);
    }
    share(vo);
    return console.log(`拼好了：${short(vo.at('full.m4a'))}`);
  }
  const voice = chooseVoice(voices, post.account, o.voice || vo.state().voice);
  const { model } = needEngine(voice.kind); // before anything changes
  const sig = signature(voice, model);
  const redo = o.redo === undefined ? [] : o.redo.split(/[,，]/).map((s) => Number(s.trim()));
  const total = vo.plan(sig).length;
  if (redo.some((n) => !Number.isInteger(n) || n < 1 || n > total)) throw new Error(`--redo 写第几句，用逗号隔开，例如 3,7。现在一共 ${total} 句`);
  const own = vo.plan(sig).filter((l) => l.mine && redo.includes(l.n));
  if (own.length) throw new Error(`第 ${own.map((l) => l.n).join('、')} 句用的是用户自己的录音，AI 不重念。想换成 AI 念的，请用户在 Studio 的「录音」里换`);
  vo.setVoice(voice.name);
  if (redo.length) vo.retake(vo.plan(sig).filter((l) => redo.includes(l.n)));
  if (o.marks) {
    const r = vo.applyMarks(sig);
    console.log(`按标记：删掉 ${r.deleted} 句，重念 ${r.again} 句`);
  }
  if (!vo.approved()) console.log('注意：这版稿子，用户还没有在 Studio 里点「定稿」');
  let lines = vo.plan(sig);
  const mine = lines.filter((l) => l.mine).length;
  const missing = vo.missing(lines);
  console.log(`${voice.name}：一共 ${lines.length} 句，${mine ? `${mine} 句用户自己录了，` : ''}要念 ${missing.length} 句`);
  if (missing.length) {
    fs.mkdirSync(vo.at('lines'), { recursive: true });
    await speak(voice, missing, (l, i) => console.log(`${i}/${missing.length}\t第 ${l.n} 句\t${l.seconds} 秒\t${l.text}${l.odd ? '\t← 快慢不太对，听一下' : ''}`));
  }
  // The user may have recorded a line while the AI was reading
  const latest = vo.plan(sig);
  if (!vo.missing(latest).length) lines = latest;
  const made = vo.build(lines, { voice: voice.name, sig });
  share(vo);
  console.log(`\n做好了，${clock(made.seconds)}：${short(vo.at('full.m4a'))}`);
  if (made.sections.length > 1) made.sections.forEach((s, i) => console.log(`  ${i + 1} ${s.name}\t${clock(s.start)} 到 ${clock(s.end)}`));
  const left = vo.marks();
  if (left.length) console.log(`\n还有 ${left.length} 个标记没改：${CMD} voice marks ${path.basename(post.dir)}`);
  console.log(`\n让用户在 Studio 里听：作品 → 创作专区 → 口播`);
}

export async function runVoice(args) {
  const [sub, ...rest] = args;
  if (!sub) return printPage('voice');
  if (!Object.hasOwn(HELP.voice.subs, sub)) throw new Error(unknownMessage(['voice'], sub));
  const options = Object.fromEntries(ALLOWED[sub].map((k) => [k, sub === 'setup' && k === 'preset' ? flag : OPTIONS[k]]));
  const { values: o, positionals } = parseArgs({ args: rest, options, allowPositionals: true });
  const [min, max] = { setup: [0, 0], list: [0, 0], try: [1, 2] }[sub] || [1, 1];
  if (positionals.length < min || positionals.length > max) throw new Error(`参数不对，见 ${CMD} voice ${sub} --help`);
  if (sub === 'setup') {
    await setup(o);
    if (aiVoice().off) console.log(`\n注意：AI 配音现在关着，要用先打开：${CMD} config ai-voice on`);
    return;
  }

  const root = home();
  const voices = createVoices(root);
  if (sub === 'list') {
    const all = o.account ? voices.forAccount(needAccount(o.account)) : voices.list();
    if (o.json) return console.log(JSON.stringify(all, null, 1));
    all.forEach((v) => console.log(`${v.name}\t${v.account || '公用'}\t${describe(v)}`));
    return console.log(`(${all.length})`);
  }
  if (sub === 'add') {
    const v = add(voices, positionals[0], o);
    return console.log(`加好了\t${v.name}\t${v.account || '公用'}\t${describe(v)}\n先听一下：${CMD} voice try "${v.name}"`);
  }
  if (sub === 'edit') {
    if (!Object.keys(o).length) throw new Error(`没写要改什么，见 ${CMD} voice edit --help`);
    const v = voices.edit(positionals[0], { to: o.name, said: o.said, style: o.style, account: o.account === undefined ? undefined : o.account === 'public' ? '' : needAccount(o.account) });
    return console.log(`改好了\t${v.name}\t${v.account || '公用'}\t${describe(v)}`);
  }
  if (sub === 'remove') {
    const posts = voices.used()[positionals[0]] || [];
    const to = voices.remove(positionals[0]);
    return console.log(`删掉了，还能从这里找回：${short(to)}${posts.length ? `\n这些作品还在用它，要另选一个：${posts.map((p) => p.post).join('、')}` : ''}`);
  }
  if (sub === 'try') {
    if (aiVoice().off) throw new Error(OFF);
    const v = voices.get(positionals[0]);
    const file = path.join(voices.dir, v.name, 'preview.wav');
    await speak(v, [{ file, text: positionals[1] || TRY }]);
    return console.log(`试听：${short(file)}`);
  }

  const post = findPost(root, positionals[0], o.account);
  if (sub === 'say') return say(voices, post, o);
  const vo = openVoiceover(post.dir);
  if (sub === 'marks') {
    if (o.clear) {
      vo.clearMarks();
      return console.log('标记都清掉了');
    }
    const marks = vo.marks();
    if (o.json) return console.log(JSON.stringify(marks, null, 1));
    marks.forEach((m) => console.log(`第 ${m.n} 句\t${MARKS[m.kind]}\t${m.text}\t${m.note}`.trimEnd()));
    return console.log(`(${marks.length})`);
  }
  const made = vo.built();
  if (!made) throw new Error(`还没有生成口播，先运行 ${CMD} voice say ${positionals[0]}`);
  const listen = listener();
  if (!listen) throw new Error('核对要用 whisper-cli 和它的模型：brew install whisper-cpp，再把 ggml 模型放进 ~/.cache/whisper-cpp/。没有也行，请用户自己听');
  // In a long file whisper sometimes skips a sentence, so a line only counts when it also sounds wrong by itself
  const odd = compare(made.lines, listen(vo.at('full.wav'))).flatMap(({ n }) => {
    const l = made.lines[n - 1];
    return compare([l], listen(vo.fileOf(l.key))).map((x) => ({ ...x, n }));
  });
  if (o.json) return console.log(JSON.stringify(odd, null, 1));
  odd.forEach((l) => console.log(`第 ${l.n} 句\n  稿子　${l.text}\n  听到　${l.heard}`));
  console.log(`(${odd.length}/${made.lines.length})`);
}

