// The voice-over of one post, in raw/voiceover/ :
//   script.txt     what is read (see script.mjs)          written by the user and the AI
//   state.json     which voice, which take of a line, and the script the user approved   { voice, takes, approved }
//   marks.json     what the user wants changed             { <key>: { kind, note, pause } }
//   lines/         one file per line, reused until the line, the voice or the take changes
//   recorded/      what the user recorded: <id>.wav is used, <id>-raw.wav is untouched
//   recorded.json  every take, and which one a line uses   { takes: [{ id, line, text, … }], use: { <line>: id } }
//   built.json, full.wav, full.m4a, sections/              made from the above
// Used by `ooomni voice` and by Studio.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { withLock } from '../locked.mjs';
import { readJson } from '../workspace.mjs';
import { polish } from './record.mjs';
import { dropRows, formatItems, parseScript, readItems } from './script.mjs';
import { RATE, readWav, secondsOf, silence, writeWav } from './wav.mjs';

export const MARKS = { redo: '重念', delete: '删掉', edit: '改写', pause: '改停顿' };
export const FOLDER = 'raw/voiceover';
const round = (n) => Math.round(n * 1000) / 1000;

export function openVoiceover(postDir) {
  const dir = path.join(postDir, ...FOLDER.split('/'));
  const at = (...p) => path.join(dir, ...p);
  const save = (name, data) => {
    fs.writeFileSync(at(`${name}.part`), `${JSON.stringify(data, null, 1)}\n`);
    fs.renameSync(at(`${name}.part`), at(name));
  };
  const change = (name, job) => {
    fs.mkdirSync(dir, { recursive: true });
    return withLock(at(name), () => {
      const next = job(readJson(at(name)) || {});
      save(name, next);
      return next;
    });
  };
  const state = () => ({ voice: '', takes: {}, ...readJson(at('state.json')) });
  const source = () => {
    try {
      return fs.readFileSync(at('script.txt'), 'utf8');
    } catch {
      return null;
    }
  };

  const recorded = () => ({ takes: [], use: {}, ...readJson(at('recorded.json')) });
  const fileOf = (key) => (key.startsWith('me-') ? at('recorded', `${key.slice(3)}.wav`) : at('lines', `${key}.wav`));

  /**
   * Every line of the script with its key. The same text twice gets two keys.
   * line is its name for the recordings: another voice or another comma does not change it.
   * mine is the recording it uses, if any; ai is the key of what the AI reads for it.
   */
  function plan(sig, takes = state().takes) {
    const seen = {};
    const said = {};
    const { takes: own, use } = recorded();
    return parseScript(source() ?? '').map((l, i) => {
      const nth = (seen[l.text] = (seen[l.text] ?? -1) + 1);
      const base = createHash('sha1').update(`${sig}\n${l.text}\n${nth}`).digest('hex').slice(0, 12);
      const ai = `${base}-${takes[base] || 0}`;
      const plain = l.text.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
      const again = (said[plain] = (said[plain] ?? -1) + 1);
      const line = createHash('sha1').update(`${plain}\n${again}`).digest('hex').slice(0, 12);
      const mine = own.find((t) => t.id === use[line] && t.line === line)?.id || '';
      const key = mine ? `me-${mine}` : ai;
      return { ...l, n: i + 1, base, line, mine, ai, key, file: fileOf(key) };
    });
  }

  /**
   * Keep a recording and use it. raw is the file as recorded, wav the same in our format.
   * It is kept even when the script changed meanwhile; then it belongs to no line.
   */
  function record({ line, text, raw, wav }) {
    fs.mkdirSync(at('recorded'), { recursive: true });
    const id = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
    const file = at('recorded', `${id}.wav`);
    let done;
    try {
      fs.writeFileSync(file, wav);
      done = polish(readWav(file));
      writeWav(file, [done.pcm]);
      if (raw?.length) fs.writeFileSync(at('recorded', `${id}-raw.wav`), raw);
    } catch (err) {
      fs.rmSync(file, { force: true });
      throw err;
    }
    const take = { id, line, text: String(text).slice(0, 500), seconds: round(secondsOf(done.pcm)), at: new Date().toISOString(), warn: done.warn };
    change('recorded.json', (r) => ({ takes: [...(r.takes || []), take], use: { ...r.use, [line]: id } }));
    return take;
  }

  /** Which recording a line uses; '' is the AI. A recording left over from an older script can be given to a line. */
  function useTake(line, id) {
    const text = plan('').find((l) => l.line === line)?.text;
    if (text === undefined) throw new Error('稿子里已经没有这一句了，刷新看看');
    change('recorded.json', (r) => {
      const takes = r.takes || [];
      if (id && !takes.some((t) => t.id === id)) throw new Error('没有这遍录音，刷新看看');
      return { takes: takes.map((t) => (t.id === id ? { ...t, line, text } : t)), use: { ...r.use, [line]: id } };
    });
  }

  /** Moved to recorded/.trash, so it can be found again. */
  function dropTake(id) {
    change('recorded.json', (r) => {
      const takes = r.takes || [];
      if (!takes.some((t) => t.id === id)) throw new Error('没有这遍录音，刷新看看');
      fs.mkdirSync(at('recorded', '.trash'), { recursive: true });
      for (const f of [`${id}.wav`, `${id}-raw.wav`]) if (fs.existsSync(at('recorded', f))) fs.renameSync(at('recorded', f), at('recorded', '.trash', f));
      return { takes: takes.filter((t) => t.id !== id), use: Object.fromEntries(Object.entries(r.use || {}).filter(([, v]) => v !== id)) };
    });
  }

  /** Put it together again after a recording changed. False while some lines have no sound yet. */
  function rebuild() {
    const b = built();
    const lines = plan(b?.sig ?? '');
    if (lines.some((l) => !fs.existsSync(l.file))) return false;
    build(lines, { voice: b?.voice ?? '', sig: b?.sig ?? '' });
    return true;
  }

  const approved = () => source() !== null && state().approved === hashOf(source());
  const approve = () => {
    parseScript(source() ?? '');
    change('state.json', (s) => ({ takes: {}, ...s, approved: hashOf(source()) }));
  };

  /** The script for editing. version tells whether someone else changed it meanwhile. */
  const script = () => ({ version: source() === null ? '' : hashOf(source()), items: readItems(source() ?? '') });
  function saveScript(items, version) {
    if (version !== script().version) throw new Error('稿子刚在别处改过，先刷新看看再改');
    const next = formatItems(items);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(at('script.txt.part'), next);
    fs.renameSync(at('script.txt.part'), at('script.txt'));
  }

  const built = () => readJson(at('built.json'));

  /** Marks that still wait: done ones disappear by themselves, because their line has another key now. */
  function marks() {
    const all = readJson(at('marks.json')) || {};
    return (built()?.lines || []).flatMap((l) => {
      const m = all[l.key];
      return m && MARKS[m.kind] && !(m.kind === 'pause' && m.pause !== l.pause) ? [{ ...l, kind: m.kind, note: m.note || '' }] : [];
    });
  }

  /** kind '' takes the mark away. */
  function mark(key, kind, note = '') {
    const line = built()?.lines.find((l) => l.key === key);
    if (!line) throw new Error('这一句已经重新生成过了，刷新再标');
    if (kind && !Object.hasOwn(MARKS, kind)) throw new Error('没有这种标记');
    const keys = new Set(built().lines.map((l) => l.key));
    change('marks.json', (all) => {
      const next = Object.fromEntries(Object.entries(all).filter(([k]) => keys.has(k) && k !== key));
      if (kind) next[key] = { kind, note: String(note).trim().slice(0, 500), ...(kind === 'pause' && { pause: line.pause }) };
      return next;
    });
    return marks();
  }

  /** Read these lines again: the next take gets a new key. */
  const retake = (lines) => change('state.json', (s) => ({ ...s, takes: { ...s.takes, ...Object.fromEntries(lines.map((l) => [l.base, (s.takes?.[l.base] || 0) + 1])) } }));

  /** Do the marks that need no judgement: delete, and read again (not when the AI voice is off). The others are for the AI. */
  function applyMarks(sig, reads = true) {
    const kinds = new Map(marks().map((m) => [m.key, m.kind]));
    const kindOf = (l) => kinds.get(l.key) ?? kinds.get(l.ai);
    const before = plan(built()?.sig ?? sig); // the marks are on what was heard, maybe in another voice
    const gone = before.filter((l) => kindOf(l) === 'delete');
    if (gone.length === before.length) throw new Error('每一句都标了删掉，没有剩下的了');
    const kept = before.filter((l) => kindOf(l) !== 'delete');
    if (gone.length) {
      const wasApproved = approved();
      fs.writeFileSync(at('script.txt'), dropRows(source(), new Set(gone.map((l) => l.row))));
      if (wasApproved) approve(); // the user marked these lines, so this is still their script
    }
    const after = plan(sig);
    const again = after.filter((l, i) => reads && !l.mine && kindOf(kept[i]) === 'redo');
    if (again.length && sig === built()?.sig) retake(again); // another voice reads everything again anyway
    return { deleted: gone.length, again: again.length };
  }

  /** Put the lines together. Returns what was made. */
  function build(lines, { voice, sig }) {
    const parts = [];
    const sections = [];
    let bytes = 0;
    const add = (pcm) => {
      parts.push(pcm);
      bytes += pcm.length;
    };
    const now = () => bytes / 2 / RATE;
    const out = lines.map((l) => {
      const pcm = readWav(l.file);
      if (!sections.length || sections.at(-1).name !== l.section) sections.push({ name: l.section, start: now(), from: parts.length });
      const start = now();
      add(pcm);
      const end = now();
      add(silence(l.pause));
      Object.assign(sections.at(-1), { end, to: parts.length - 1 });
      return { n: l.n, key: l.key, ...(l.mine && { mine: true }), text: l.text, pause: l.pause, section: sections.length - 1, start: round(start), end: round(end) };
    });
    fs.rmSync(at('sections'), { recursive: true, force: true });
    fs.rmSync(at('full.m4a'), { force: true }); // made again from full.wav by the caller
    if (sections.length > 1) fs.mkdirSync(at('sections'));
    const made = sections.map((s, i) => {
      const name = s.name || (sections.length > 1 ? `第 ${i + 1} 段` : '全文');
      const file = `sections/${String(i + 1).padStart(2, '0')}-${name.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40)}.wav`;
      if (sections.length > 1) writeWav(at(file), parts.slice(s.from, s.to));
      return { name, start: round(s.start), end: round(s.end), file: sections.length > 1 ? file : 'full.wav' };
    });
    writeWav(at('full.wav'), parts);
    const result = { voice, sig, script: hashOf(source()), madeAt: new Date().toISOString(), seconds: round(now()), sections: made, lines: out };
    save('built.json', result);
    return result;
  }

  return {
    dir, at, source, script, saveScript, approved, approve, state, plan, built, marks, mark, retake, applyMarks, build, rebuild, recorded, record, useTake, dropTake, fileOf,
    setVoice: (voice) => change('state.json', (s) => ({ takes: {}, ...s, voice })),
    renameVoice: (from, to) => {
      if (state().voice === from) change('state.json', (s) => ({ ...s, voice: to }));
      if (built()?.voice === from) save('built.json', { ...built(), voice: to });
    },
    /** full.wav and every section, as made last. */
    soundFiles: () => [...new Set(['full.wav', ...(built()?.sections || []).map((s) => s.file)])],
    clearMarks: () => change('marks.json', () => ({})),
    /** The script was edited, or another voice was chosen, since the sound was made. */
    outdated: () => {
      const b = built();
      if (!b) return false;
      if (b.script !== hashOf(source()) || (state().voice || b.voice) !== b.voice) return true;
      return plan(b.sig).some((l, i) => l.key !== b.lines[i]?.key);
    },
    missing: (lines) => lines.filter((l) => !fs.existsSync(l.file)),
    secondsOf: (file) => secondsOf(readWav(file)),
  };
}

const hashOf = (s) => createHash('sha1').update(s ?? '').digest('hex').slice(0, 12);

/** The words to paste to the AI while the script is still being discussed, and when it is ready. */
export function askScript(post, items, approved, cmd, voice = '') {
  const notes = items.filter((i) => i.type === 'line' && i.note);
  if (notes.length) return `${post} 的口播稿有 ${notes.length} 句想让你改：\n${notes.map((i) => `- 「${i.text}」：${i.note}`).join('\n')}\n\n稿子在 ${FOLDER}/script.txt。改好一句，就删掉它下面的「# 改：」。别的句子不要动，也先不要生成声音，改完我再看。`;
  return approved ? `${post} 的口播稿定稿了${voice ? `，用「${voice}」念` : ''}。运行 ${cmd} voice say ${post}${voice ? ` -v "${voice}"` : ''}，再用 voice check 核对一遍，好了叫我去听。` : '';
}

/** The words to paste to the AI. */
export function askFor(post, marks, cmd, voice = '') {
  const lines = marks.map((m) => `- 第 ${m.n} 句「${m.text}」：${MARKS[m.kind]}${m.note ? `。${m.note}` : ''}`);
  if (voice) lines.push(`- 音色换成「${voice}」`);
  return `${post} 的口播要改 ${lines.length} 处：\n${lines.join('\n')}\n\n先按「改写」和「改停顿」改好分句稿，再运行 ${cmd} voice say ${post} --marks，删掉和重念它会自己做。改完告诉我每一句改成了什么。`;
}
