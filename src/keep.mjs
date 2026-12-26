// Runs in the background and keeps one server alive: node keep.mjs <state file> <command...>
import { spawn } from 'node:child_process';
import fs from 'node:fs';

export const NO_RESTART = 78; // the server says that trying again will not help, e.g. its port is taken

const [state, ...command] = process.argv.slice(2);
if (state) {
  fs.writeFileSync(state, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
  let child;
  let timer;
  let wait = 1000;
  const leave = (code) => {
    try {
      // a newer keeper may have taken over the file
      if (JSON.parse(fs.readFileSync(state, 'utf8')).pid === process.pid) fs.rmSync(state);
    } catch {
      // already gone
    }
    process.exit(code);
  };
  const run = () => {
    const from = Date.now();
    child = spawn(process.execPath, command, { stdio: 'inherit' });
    child.on('exit', (code) => {
      child = null;
      if (code === 0 || code === NO_RESTART) return leave(code);
      if (Date.now() - from > 60_000) wait = 1000;
      console.error(`${new Date().toISOString()} 停了（${code ?? '被中断'}），${wait / 1000} 秒后重新打开`);
      timer = setTimeout(run, wait);
      wait = Math.min(wait * 2, 60_000);
    });
  };
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => {
      clearTimeout(timer);
      if (!child) return leave(0);
      child.removeAllListeners('exit');
      child.on('exit', () => leave(0));
      child.kill('SIGTERM');
      setTimeout(() => child?.kill('SIGKILL'), 3000).unref();
    });
  }
  run();
}
