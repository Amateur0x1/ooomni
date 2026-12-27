import { test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createReport, listReports, readReport, removeReport, saveReport, setReferenceAccounts } from '../studio/research.mjs'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-research-'))
const media = path.join(root, 'media')
const refs = path.join(root, 'refs')
const put = (p, s) => {
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, s)
}
put(path.join(media, 'a/research/2026-01-02-主题.md'), '# 标题\n\n**开头**一句\n')
put(path.join(media, 'a/research/raw/x-2026-01-01/report.md'), '> 调研日期：2026-01-01\n')
put(path.join(media, 'a/account.json'), '秘密')
put(path.join(media, 'b/x'), '')
put(path.join(refs, 'r1/meta.json'), JSON.stringify({ title: 't', projects: ['通用', 'a'] }))

test('列出调研，原始数据分开，只能读列出来的', () => {
  const list = listReports(media, 'a')
  assert.deepEqual(list.map((r) => [r.title, r.date, r.raw, r.intro]), [['标题', '2026-01-02', false, '开头一句'], ['report', '2026-01-01', true, '']])
  assert.match(readReport(media, 'a', list[0].file), /开头/)
  for (const f of ['../account.json', '/etc/passwd', '']) assert.throws(() => readReport(media, 'a', f), /没有这份/)
  assert.throws(() => readReport(media, '..', 'x.md'))
  assert.deepEqual(listReports(media, 'b'), [])
})

test('改参考归哪些账号：别的内容不动，乱写的不收', () => {
  setReferenceAccounts(refs, media, 'r1', ['b'])
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(refs, 'r1/meta.json'), 'utf8')), { title: 't', projects: ['通用', 'b'] })
  assert.throws(() => setReferenceAccounts(refs, media, '../media', ['a']))
  assert.throws(() => setReferenceAccounts(refs, media, '.', ['a']))
  assert.throws(() => setReferenceAccounts(refs, media, 'r1', ['nope']))
})

test('自己写调研：新建、保存、移走；别处改过就不盖掉', () => {
  const file = createReport(media, 'b', ' 观众/想看 什么？ ')
  assert.match(file, /^\d{4}-\d{2}-\d{2}-观众-想看-什么\.md$/)
  assert.notEqual(createReport(media, 'b', '观众/想看 什么？'), file)
  const first = readReport(media, 'b', file)
  assert.equal(first, '# 观众/想看 什么？\n')
  saveReport(media, 'b', file, '# 新\n\n正文\n', first)
  assert.throws(() => saveReport(media, 'b', file, '旧的又来了', first), /别处改过/)
  assert.equal(readReport(media, 'b', file), '# 新\n\n正文\n')
  removeReport(media, 'b', file)
  assert.ok(!listReports(media, 'b').some((r) => r.file === file))
  assert.equal(fs.readdirSync(path.join(media, 'b/research/.trash')).length, 1)
  assert.throws(() => createReport(media, 'b', ' '))
  assert.throws(() => createReport(media, '../a', 'x'))
  assert.throws(() => saveReport(media, 'a', '../account.json', 'x', '秘密'))
  const raw = 'raw/x-2026-01-01/report.md'
  assert.throws(() => saveReport(media, 'a', raw, 'x', readReport(media, 'a', raw)), /原始数据/)
  assert.throws(() => removeReport(media, 'a', raw), /原始数据/)
})
