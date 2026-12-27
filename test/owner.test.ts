// 素材和 Skill 的归属：公共的，还是某个账号自己的
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ownerOf, ownerRecord, checkOwner } from '../studio/owner.mjs'
import { scanSkills, setSkillOwner } from '../studio/skills.mjs'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'omni-owner-')))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))
const put = (rel, text) => {
  fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true })
  fs.writeFileSync(path.join(tmp, rel), text)
}

test('记了归属按记的，没记看位置', () => {
  assert.deepEqual(
    [ownerOf('', 'audio/sfx/a.mp3'), ownerOf('', 'media/travel/assets/a.png'), ownerOf('public', 'media/travel/assets/a.png'), ownerOf('b', 'audio/sfx/a.mp3'), ownerOf('', 'media/travel/posts/a.png')],
    ['', 'travel', '', 'b', ''],
  )
  assert.deepEqual([ownerRecord('travel', 'media/travel/assets/a'), ownerRecord('', 'media/travel/assets/a'), ownerRecord('', 'images/a')], [null, 'public', null])
  fs.mkdirSync(path.join(tmp, 'media/a'), { recursive: true })
  checkOwner(path.join(tmp, 'media'), 'a')
  for (const bad of ['..', 'nope', 'public', null, 'a\nx: 1']) assert.throws(() => checkOwner(path.join(tmp, 'media'), bad))
})

test('改 Skill 归属只动 account 一行，改回公共就和原来一样', () => {
  const source = '---\nname: s1\ndescription: d\nmetadata:\n  title: 标题\n  type: 做作品\n---\n\n正文\n---\naccount: 别动\n'
  put('skills/s1/SKILL.md', source)
  put('skills/s2/SKILL.md', '---\nname: s2\ndescription: d\n---\n正文\n')
  put('media/a/skills/s3/SKILL.md', '---\nname: s3\n---\n')
  put('outside/SKILL.md', '---\nname: x\n---\n')
  const roots = [{ dir: path.join(tmp, 'media/a/skills'), account: 'a' }, { dir: path.join(tmp, 'skills'), account: '' }]
  const owners = () => Object.fromEntries(scanSkills(roots).map((s) => [s.name, s.account]))
  assert.deepEqual(owners(), { s1: '', s2: '', s3: 'a' })
  for (const s of ['s1', 's2']) setSkillOwner(roots, path.join(tmp, 'skills', s), 'a')
  setSkillOwner(roots, path.join(tmp, 'media/a/skills/s3'), '')
  assert.deepEqual(owners(), { s1: 'a', s2: 'a', s3: '' })
  assert.equal(scanSkills(roots).find((s) => s.name === 's1').title, '标题')
  setSkillOwner(roots, path.join(tmp, 'skills/s1'), '')
  assert.equal(fs.readFileSync(path.join(tmp, 'skills/s1/SKILL.md'), 'utf8'), source)
  assert.throws(() => setSkillOwner(roots, path.join(tmp, 'outside'), 'a'))
})

test('ooomni assets find --account 不带出别的账号自己的素材', () => {
  put('images/shared.png', 'x')
  put('media/a/assets/logo-a.png', 'x1')
  put('media/b/assets/logo-b.png', 'x2')
  const run = (...args) => {
    const r = spawnSync('python3', [fileURLToPath(new URL('../src/assets/assets.py', import.meta.url)), ...args], { env: { ...process.env, OOOMNI_HOME: tmp }, encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    return r.stdout.split('\n').map((l) => l.split('\t')[0]).filter((l) => l.includes('/') && !l.includes(' '))
  }
  run('scan', '--offline')
  assert.deepEqual(run('find'), ['images/shared.png', 'media/a/assets/logo-a.png', 'media/b/assets/logo-b.png'])
  assert.deepEqual(run('find', '--account', 'a'), ['images/shared.png', 'media/a/assets/logo-a.png'])
  run('set', 'shared', 'account', 'b')
  run('set', 'logo-a', 'account', 'public')
  assert.deepEqual(run('find', '--account', 'public'), ['media/a/assets/logo-a.png'])
})
