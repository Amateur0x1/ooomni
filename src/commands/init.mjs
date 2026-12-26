import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { printPage } from '../help.mjs';
import { CMD, CONFIG, findHome, MARKER, PROGRAM, readJson, short } from '../workspace.mjs';

const DIRS = ['media', 'references/market', 'audio/sfx', 'audio/bgm', 'images', 'videos', 'skills'];

const guide = `# 这是一个 Ooomni 内容文件夹

一个人的自媒体内容都在这里：账号、作品、参考、素材、Skills。

1. 先运行 \`${CMD} status\`，看有哪些账号、现在该做什么。
2. 要做某条作品，运行 \`${CMD} show <作品>\`，一次看全它的资料。命令怎么用：\`${CMD} --help\`。
3. 发布、花钱、替用户联系别人，都要用户自己决定。做到要用户拍板的地方就停下来问。
4. 用户说「更新 Ooomni」，就运行 \`${CMD} update\`，再用几句话说说新版有什么。

文件夹：
- \`media/<账号>/posts/<作品>/\`：一条作品一个文件夹。\`draft.md\` 或 \`raw/draft.md\` 是稿子；\`raw/\` 放工程文件；\`xhs\` \`douyin\` \`wechat\` \`bilibili\` \`instagram\` \`youtube\` \`x\` 放各平台要发的成片、封面和文案。
- \`media/<账号>/schedule.json\`：灵感、选题和排期。\`media/<账号>/research/\`：调研。
- \`references/market/\`：参考。\`audio/\` \`images/\` \`videos/\`：能反复用的素材，用 \`${CMD} assets\` 找。
- \`skills/\`：一类作品的完整做法。
`;

/** Real location of a folder that may not exist yet, so a link cannot hide that it is inside the program. */
function realOf(dir) {
  let at = dir;
  while (!fs.existsSync(at)) at = path.dirname(at);
  return path.join(fs.realpathSync(at), path.relative(at, dir));
}

export async function runInit(args) {
  const { positionals } = parseArgs({ args, options: {}, allowPositionals: true });
  if (!positionals.length) {
    const now = findHome();
    printPage('init');
    console.log(`\n现在用的：${now ? short(now.dir) : '还没有绑定'}`);
    return;
  }
  if (positionals.length > 1) throw new Error('只写一个文件夹；路径里有空格就加引号');
  const dir = path.resolve(positionals[0]);
  const real = realOf(dir);
  if (real === PROGRAM || real.startsWith(PROGRAM + path.sep)) throw new Error('内容要和程序分开放，换一个文件夹');
  if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) throw new Error(`这不是文件夹：${dir}`);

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

  console.log(`绑定好了：${short(dir)}`);
  console.log(made.length ? `新建了：${made.join('  ')}` : '需要的都在，没有新建东西');
  if (waiting.length) console.log(`已经有 ${waiting.join('、')}，没有改动。建议自己加一行：做内容相关的事，先运行 \`${CMD} status\``);
  console.log(`平时在别的文件夹里打开 AI 的话，把这行加进那里的 AGENTS.md 或 CLAUDE.md：做内容相关的事，先读 ${short(dir)}/AGENTS.md`);
  console.log(`\n下一步：${CMD} account add <id> "<名字>"，再运行 ${CMD} studio`);
  if (process.env.OOOMNI_HOME && path.resolve(process.env.OOOMNI_HOME) !== dir) console.log(`注意：环境变量 OOOMNI_HOME 指着 ${process.env.OOOMNI_HOME}，它会优先生效`);
}
