import { test } from 'vitest'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createAccounts } from '../studio/account.mjs'

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)])
function setup(fetchImage?: any) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'omni-account-'))
  fs.mkdirSync(path.join(root, 'a'))
  const file = path.join(root, 'a/account.json')
  fs.writeFileSync(file, JSON.stringify({ name: '甲', platforms: { xhs: { id: '1', avatarUrl: 'http://cdn.example/a.png' } } }))
  return { root, file, api: createAccounts({ mediaRoot: root, fetchImage }) }
}

test('改资料不动平台绑定，清空的字段会去掉', () => {
  const { file, api } = setup()
  api.update('a', { name: ' 乙 ', bio: '做饭', project: 'p1', platforms: {}, avatar: '../x' })
  let info = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.deepEqual([info.name, info.bio, info.project, info.platforms.xhs.id, info.avatar], ['乙', '做饭', 'p1', '1', undefined])
  api.update('a', { bio: '', project: 'a' })
  info = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.ok(!('bio' in info) && !('project' in info))
  assert.throws(() => api.update('a', { name: ' ' }), /名字/)
  assert.throws(() => api.update('../a', { name: 'x' }), /不存在/)
})

test('换头像保留旧文件，只收真的图片', () => {
  const { root, api } = setup()
  fs.writeFileSync(path.join(root, 'a/avatar.png'), PNG)
  assert.equal(api.read('a').avatarUrl, '/media/a/avatar.png')
  api.saveAvatar('a', PNG)
  api.saveAvatar('a', PNG)
  assert.match(api.read('a').avatarUrl, /avatar-\d+_?\.png$/)
  assert.equal(fs.readdirSync(path.join(root, 'a')).filter((f) => f.startsWith('avatar')).length, 3)
  assert.throws(() => api.saveAvatar('a', Buffer.from('<svg onload=alert(1)>aaaaaaaa')), /只支持/)
})

test('用平台头像：只用绑定里记的地址，并走 https', async () => {
  const seen = []
  const { api } = setup(async (url) => {
    seen.push(url)
    return new Response(PNG)
  })
  await api.avatarFromPlatform('a', 'xhs')
  assert.deepEqual(seen, ['https://cdn.example/a.png'])
  assert.match(api.read('a').avatarUrl, /avatar-/)
  await assert.rejects(api.avatarFromPlatform('a', 'douyin'), /没有读到/)
  await assert.rejects(api.avatarFromPlatform('a', '__proto__'), /没有读到/)
})

test('account.json 坏了就不保存，不会盖掉', () => {
  const { file, api } = setup()
  fs.writeFileSync(file, '{坏')
  assert.throws(() => api.update('a', { name: 'x' }))
  assert.equal(fs.readFileSync(file, 'utf8'), '{坏')
})
