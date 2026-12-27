import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { listPlaces } from '../agents.mjs';
import { bindHome } from '../bind.mjs';
import { printPage } from '../help.mjs';
import { installed } from '../starter.mjs';
import { CMD, findHome, short } from '../workspace.mjs';
import { installSkill } from './skill.mjs';

/** These folders are outside the content folder, so nothing is put there without a yes. */
async function offerSkill() {
  const places = listPlaces().filter((p) => p.used && ['missing', 'old'].includes(p.state));
  if (!places.length) return;
  console.log(`\n让这台电脑上的 AI 会用 Ooomni，要在这些地方放一份说明：\n${places.map((p) => `  ${p.name}：${short(p.file)}`).join('\n')}`);
  if (!process.stdin.isTTY || !process.stdout.isTTY) return console.log(`先问用户，同意了再运行：${CMD} skill install`);
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await ask.question('现在放吗？(y/n) ').finally(() => ask.close());
  if (/^(y|yes|好|是)$/i.test(answer.trim())) installSkill(places.map((p) => p.id));
  else console.log(`没有放。以后想要：${CMD} skill install`);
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
  const { made, waiting } = bindHome(dir);

  console.log(`绑定好了：${short(dir)}`);
  console.log(made.length ? `新建了：${made.join('  ')}` : '需要的都在，没有新建东西');
  if (waiting.length) console.log(`已经有 ${waiting.join('、')}，没有改动。建议自己加一行：做内容相关的事，先运行 \`${CMD} status\``);
  console.log(`平时在别的文件夹里打开 AI 的话，把这行加进那里的 AGENTS.md 或 CLAUDE.md：做内容相关的事，先读 ${short(dir)}/AGENTS.md`);
  await offerSkill();
  if (!installed(dir)) console.log(`\n想要现成的音效、配乐和做视频的 Skill，问过用户再运行：${CMD} starter`);
  console.log(`\n下一步：${CMD} account add <id> "<名字>"，再运行 ${CMD} studio`);
  if (process.env.OOOMNI_HOME && path.resolve(process.env.OOOMNI_HOME) !== dir) console.log(`注意：环境变量 OOOMNI_HOME 指着 ${process.env.OOOMNI_HOME}，它会优先生效`);
}
