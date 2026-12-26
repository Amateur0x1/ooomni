// 素材和 Skill 归谁：'' 是公共的，否则是账号 id
import fs from 'node:fs'
import path from 'node:path'

const PUBLIC = 'public'

/** 记了归属就按记的；没记就看位置：media/<账号>/assets、media/<账号>/skills 里的归那个号 */
export function ownerOf(recorded, key) {
  if (recorded) return recorded === PUBLIC ? '' : recorded
  return key.match(/^media\/([^/]+)\/(assets|skills)\//)?.[1] || ''
}

/** 要记下来的值；和位置一致就不用记，返回 null */
export const ownerRecord = (owner, key) => (owner === ownerOf('', key) ? null : owner || PUBLIC)

export function checkOwner(mediaRoot, owner) {
  if (owner === '') return
  if (typeof owner !== 'string' || owner === PUBLIC || !/^[\w-]+$/.test(owner) || !fs.existsSync(path.join(mediaRoot, owner))) throw new Error('没有这个账号')
}
