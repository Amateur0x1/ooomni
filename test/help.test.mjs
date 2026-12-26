import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COMMANDS } from '../src/cli.mjs';
import { HELP, findPage, renderPage, wantsHelp } from '../src/help.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (args, env = {}) => {
  const { OOOMNI_COMMAND, ...rest } = process.env;
  return spawnSync('node', ['bin/ooomni.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...rest, ...env } });
};

function* pages(subs = HELP, prefix = []) {
  for (const [name, node] of Object.entries(subs)) {
    yield { names: [...prefix, name], node };
    if (node.subs) yield* pages(node.subs, [...prefix, name]);
  }
}

test('every command has a page, and every page a command', () => {
  assert.deepEqual(Object.keys(HELP).sort(), Object.keys(COMMANDS).sort());
  const parsers = [...readFileSync(new URL('../src/assets/assets.py', import.meta.url), 'utf8').matchAll(/add_parser\('(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(parsers.filter((n) => !Object.hasOwn(HELP.assets.subs, n)), []);
});

test('every page says what it is, its risk and its usage', () => {
  for (const { names, node } of pages()) {
    assert.ok(node.summary && node.usage?.length, names.join(' '));
    assert.ok(['read', 'write'].includes(node.risk), names.join(' '));
    assert.equal(findPage(names).node, node);
    assert.ok(wantsHelp([...names, '-h']));
    assert.match(renderPage(names, node), /Usage:\n {2}ooomni /);
  }
});

test('the CLI prints the page it was asked for, under the name it is called by', () => {
  for (const args of [['refs', 'note'], ['assets', 'find'], ['doctor']]) {
    const page = `${renderPage(args, findPage(args).node)}\n`;
    assert.equal(run([...args, '--help']).stdout, page);
    assert.equal(run(['help', ...args]).stdout, page);
  }
  const named = run(['refs', '--help'], { OOOMNI_COMMAND: 'my tool' }).stdout;
  assert.match(named, /my tool refs list/);
  assert.doesNotMatch(named, /ooomni/);
  const bad = run(['nosuch']);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Choose from: .*status/);
});
