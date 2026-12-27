import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { listPlaces } from '../agents.mjs';
import { studio } from './studio.mjs';
import { CMD, findHome, PROGRAM, short } from '../workspace.mjs';

const version = (bin, arg) => {
  const r = spawnSync(bin, [arg], { encoding: 'utf8', timeout: 10_000 });
  return r.status === 0 ? (r.stdout || r.stderr).split('\n')[0].trim() : '';
};

export async function runDoctor() {
  let bad = 0;
  const say = (ok, name, text) => {
    if (ok === false) bad++;
    console.log(`${ok ? '✓' : ok === false ? '✗' : '–'} ${name}：${text}`);
  };
  const node = Number(process.versions.node.split('.')[0]);
  say(node >= 20, 'Node.js', node >= 20 ? process.version : `${process.version}，要 20 或更新`);
  const found = findHome();
  say(Boolean(found && fs.existsSync(found.dir)), '内容文件夹', found ? (fs.existsSync(found.dir) ? short(found.dir) : `不见了：${found.dir}`) : `还没绑定，运行 ${CMD} init <文件夹>`);
  const built = fs.existsSync(path.join(PROGRAM, 'studio', 'dist', 'index.html'));
  say(built, 'Studio 网页', built ? '打包好了' : `还没打包，在 ${short(PROGRAM)} 里运行 npm install 和 npm run build`);
  const service = studio();
  const up = (await service.health()) === 'up';
  say(up || null, 'Studio', up ? `开着：${service.url}` : `没开，运行 ${CMD} studio`);
  const py = version('python3', '--version');
  say(py ? true : null, 'Python 3', py || `没有。只有 ${CMD} assets 要用`);
  const ff = version('ffmpeg', '-version');
  say(ff ? true : null, 'ffmpeg', ff || '没有。只有收藏画面和声音分开的视频时要用');
  const TEXT = { missing: `还不认识 Ooomni，运行 ${CMD} skill install`, old: `说明是旧的，运行 ${CMD} skill install`, other: '有别的同名 Skill' };
  for (const p of listPlaces().filter((x) => x.used)) say(!TEXT[p.state] || null, p.name, TEXT[p.state] || '会用 Ooomni');
  console.log(`\n浏览器插件：装没装、怎么装，看 ${service.url}/extension（文件夹：${path.join(PROGRAM, 'extension')}）`);
  if (bad) process.exitCode = 1;
}
