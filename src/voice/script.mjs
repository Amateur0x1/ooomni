// The script of a voice-over: one line is read in one go.
//   ## 开头                 starts a section
//   一句话。|0.6             the number is the pause after it, in seconds
//   一句话。                 without a number, the punctuation decides
//   # 这是说明               not read
//   # 改：太书面了           not read: what the user wants the AI to change in the line above
const SECTION_END = 1;
const MAX_PAUSE = 10;

const guess = (text) => (/[。？！?!…]["”』」）)]*$|\.$/.test(text) ? 0.5 : 0.25);

/** [{ row, section, text, pause }]; row is the line in the file, counted from 0. */
export function parseScript(source) {
  const lines = [];
  let section = '';
  source.split(/\r?\n/).forEach((raw, row) => {
    const s = raw.trim();
    const head = s.match(/^##+\s*(.*)$/);
    if (head) return void (section = head[1].trim());
    if (!s || s.startsWith('#')) return;
    const m = s.match(/^(.*?)\s*[|｜]\s*(\d+(?:\.\d+)?)?\s*$/);
    const text = (m ? m[1] : s).trim();
    if (!/[\p{L}\p{N}]/u.test(text)) throw new Error(`分句稿第 ${row + 1} 行没有能念的字：${s}`);
    if (/[|｜]/.test(text)) throw new Error(`分句稿第 ${row + 1} 行的停顿看不懂，写成「一句话。|0.6」：${s}`);
    if (Number(m?.[2]) > MAX_PAUSE) throw new Error(`分句稿第 ${row + 1} 行停太久了，最多 ${MAX_PAUSE} 秒`);
    lines.push({ row, section, text, pause: m?.[2] === undefined ? null : Number(m[2]) });
  });
  if (!lines.length) throw new Error('分句稿是空的');
  return lines.map((l, i) => ({ ...l, pause: l.pause ?? (lines[i + 1] && lines[i + 1].section !== l.section ? SECTION_END : guess(l.text)) }));
}

const NOTE = /^#\s*改[：:]\s*(.*)$/;

/** The script as the user edits it: sections, lines with their note, and remarks. formatItems turns it back. */
export function readItems(source) {
  const items = [];
  for (const raw of source.split(/\r?\n/)) {
    const s = raw.trim();
    if (!s) continue;
    const head = s.match(/^##+\s*(.*)$/);
    const note = s.match(NOTE);
    const last = items.at(-1);
    if (head) items.push({ type: 'section', text: head[1].trim() });
    else if (note && last?.type === 'line') last.note = [last.note, note[1]].filter(Boolean).join('；');
    else if (s.startsWith('#')) items.push({ type: 'remark', text: s.slice(1).trim() });
    else {
      const m = s.match(/^(.*?)\s*[|｜]\s*(\d+(?:\.\d+)?)?\s*$/);
      items.push({ type: 'line', text: (m ? m[1] : s).trim(), pause: m?.[2] === undefined ? null : Number(m[2]), note: '' });
    }
  }
  return items;
}

const flat = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export function formatItems(items) {
  const out = [];
  for (const i of items) {
    const text = flat(i.text);
    if (i.type === 'section') out.push(...(out.some((l) => !l.startsWith('# ')) ? [''] : []), `## ${text}`);
    else if (i.type === 'remark') out.push(`# ${text}`);
    else if (text) {
      if (text.startsWith('#') || /[|｜]/.test(text)) throw new Error(`这一句里不能有 | ，也不能用 # 开头：${text}`);
      out.push(i.pause === null || i.pause === undefined || i.pause === '' ? text : `${text}|${Number(i.pause)}`);
      if (flat(i.note)) out.push(`# 改：${flat(i.note)}`);
    }
  }
  const source = `${out.join('\n')}\n`;
  parseScript(source);
  return source;
}

export const dropRows = (source, rows) => source.split('\n').filter((_, i) => !rows.has(i)).join('\n');
export const langOf = (text) => (/[\u3040-\u30ff]/.test(text) ? 'Japanese' : /[\uac00-\ud7af]/.test(text) ? 'Korean' : /[\u3400-\u9fff]/.test(text) ? 'Chinese' : 'English');

/** Which lines the listener heard differently: [{ n, text, heard }]. Both sides are compared letter by letter. */
export function compare(lines, transcript) {
  const plain = (s) => [...s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')];
  const want = lines.flatMap((l, i) => plain(l.text).map((c) => ({ c, i })));
  const got = plain(transcript);
  const w = got.length + 1;
  const cost = new Uint16Array((want.length + 1) * w);
  for (let a = want.length; a >= 0; a--) {
    for (let b = got.length; b >= 0; b--) {
      const at = a * w + b;
      if (a === want.length) cost[at] = got.length - b;
      else if (b === got.length) cost[at] = want.length - a;
      else cost[at] = Math.min(cost[at + w + 1] + (want[a].c === got[b] ? 0 : 1), cost[at + w] + 1, cost[at + 1] + 1);
    }
  }
  const heard = lines.map(() => '');
  const wrong = new Set();
  for (let a = 0, b = 0, line = 0; a < want.length || b < got.length; ) {
    const at = a * w + b;
    if (a < want.length) line = want[a].i;
    if (a < want.length && b < got.length && cost[at] === cost[at + w + 1] + (want[a].c === got[b] ? 0 : 1)) {
      if (want[a].c !== got[b]) wrong.add(line);
      heard[line] += got[b];
      a++;
      b++;
    } else if (a < want.length && cost[at] === cost[at + w] + 1) {
      wrong.add(line);
      a++;
    } else {
      // an extra sound between two lines belongs to the one before it
      const owner = a > 0 && (a === want.length || want[a - 1].i !== want[a].i) ? want[a - 1].i : line;
      wrong.add(owner);
      heard[owner] += got[b];
      b++;
    }
  }
  return [...wrong].sort((x, y) => x - y).map((i) => ({ n: i + 1, text: lines[i].text, heard: heard[i] }));
}
