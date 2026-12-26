import path from 'node:path';
import { parseArgs } from 'node:util';
import { bindHome } from '../bind.mjs';
import { printPage } from '../help.mjs';
import { CMD, findHome, short } from '../workspace.mjs';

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
  console.log(`\n下一步：${CMD} account add <id> "<名字>"，再运行 ${CMD} studio`);
  if (process.env.OOOMNI_HOME && path.resolve(process.env.OOOMNI_HOME) !== dir) console.log(`注意：环境变量 OOOMNI_HOME 指着 ${process.env.OOOMNI_HOME}，它会优先生效`);
}
