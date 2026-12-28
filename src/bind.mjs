// Making a folder the content folder. Used by `ooomni init` and by the page that asks for one.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CMD, CONFIG, MARKER, PROGRAM, readJson } from './workspace.mjs';

const DIRS = ['media', 'references/market', 'audio/sfx', 'audio/bgm', 'images', 'videos', 'skills'];

const guide = `# 这是一个 Ooomni 内容文件夹

一个人的自媒体内容都在这里：账号、作品、参考、素材、Skills。

1. 先运行 \`${CMD} status\`，看有哪些账号、现在该做什么。
2. 要做某条作品，运行 \`${CMD} show <作品>\`，一次看全它的资料。命令怎么用：\`${CMD} --help\`。
3. 发布、花钱、替用户联系别人，都要用户自己决定。做到要用户拍板的地方就停下来问。
4. 导出视频成片时，**让视频自带封面（首帧 / 片头前 0.1–0.2 秒）与单独制作的封面图对齐**——X 等不支持单独上传封面的平台默认直接拿视频首帧当封面，其他平台起播前或兜底时也会显示首帧。
5. 用户说「更新 Ooomni」，就运行 \`${CMD} update\`，再用几句话说说新版有什么。

文件夹：
- \`media/<账号>/posts/<作品>/\`：一条作品一个文件夹。\`draft.md\` 或 \`raw/draft.md\` 是稿子；\`raw/\` 放工程文件；\`xhs\` \`douyin\` \`wechat\` \`bilibili\` \`instagram\` \`youtube\` \`x\` 放各平台要发的成片、封面和文案。
- \`media/<账号>/schedule.json\`：灵感、选题和排期。\`media/<账号>/research/\`：调研。
- \`references/market/\`：参考。\`audio/\` \`images/\` \`videos/\`：能反复用的素材，用 \`${CMD} assets\` 找。
- \`skills/\`：一类作品的完整做法。
`;

/** Real location of a folder that may not exist yet, so a link cannot hide that it is inside the program. */
function realOf(dir) { // native: on a Mac, Ooomni and ooomni are the same folder
  let at = dir;
  while (!fs.existsSync(at)) at = path.dirname(at);
  return path.join(fs.realpathSync.native(at), path.relative(at, dir));
}

export function checkHome(dir) {
  const real = realOf(dir);
  const program = realOf(PROGRAM);
  if (real === program || real.startsWith(program + path.sep)) throw new Error('内容要和程序分开放，换一个文件夹');
  if (real === path.parse(real).root || real === realOf(os.homedir())) throw new Error('这里放了电脑上所有的东西，在里面新建一个文件夹来用');
  if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) throw new Error(`这不是文件夹：${dir}`);
}

/** Existing files are never changed. Returns what was made, and guides that were already there without mentioning Ooomni. */
export function bindHome(dir) {
  checkHome(dir);
  const made = [];
  for (const d of DIRS) {
    if (fs.existsSync(path.join(dir, d))) continue;
    fs.mkdirSync(path.join(dir, d), { recursive: true });
    made.push(`${d}/`);
  }
  const waiting = [];
  for (const [name, text] of [[MARKER, `${JSON.stringify({ version: 1 }, null, 2)}\n`], ['AGENTS.md', guide], ['CLAUDE.md', '@AGENTS.md\n']]) {
    try {
      fs.writeFileSync(path.join(dir, name), text, { flag: 'wx' });
      made.push(name);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (name !== MARKER && !fs.readFileSync(path.join(dir, name), 'utf8').includes(CMD)) waiting.push(name);
    }
  }
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true });
  fs.writeFileSync(CONFIG, `${JSON.stringify({ ...readJson(CONFIG), home: dir }, null, 2)}\n`);
  return { made, waiting };
}
