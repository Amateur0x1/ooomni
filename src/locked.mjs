import fs from 'node:fs';

/** Studio and the command line may save the same file at the same moment: one at a time, or a change gets lost. */
export function withLock(file, job) {
  const lock = `${file}.lock`;
  for (let tries = 0; ; tries++) {
    try {
      fs.closeSync(fs.openSync(lock, 'wx'));
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > 10_000) fs.rmSync(lock, { force: true });
      else if (tries > 100) throw new Error('这个文件正在被别处写入，稍后再试');
      else Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try {
    return job();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}
