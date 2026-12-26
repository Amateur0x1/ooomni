// 读 SKILL.md：名字、说明，以及 metadata 里的标签（title、type、output、platforms、account）
import fs from 'node:fs'
import path from 'node:path'
import { ownerOf, ownerRecord } from './owner.mjs'

const unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, '$2')

export function parseSkill(source) {
  const m = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!m) return { fields: {}, metadata: {}, body: source }
  const fields = {}
  const metadata = {}
  let inMetadata = false
  let last = null
  for (const line of m[1].split(/\r?\n/)) {
    const nested = line.match(/^\s+([\w-]+):\s*(.*)$/)
    const top = line.match(/^([\w-]+):\s*(.*)$/)
    if (top) {
      inMetadata = top[1] === 'metadata'
      last = top[1]
      if (!inMetadata) fields[last] = /^[>|][-+]?$/.test(top[2].trim()) ? '' : unquote(top[2])
    } else if (inMetadata && nested) metadata[nested[1]] = unquote(nested[2])
    else if (!inMetadata && last && line.trim()) fields[last] = `${fields[last]} ${line.trim()}`.trim()
  }
  return { fields, metadata, body: m[2].trim() }
}

const list = (s) => String(s || '').replace(/^\[|\]$/g, '').split(/[,，、]/).map(unquote).filter(Boolean)

const keyIn = (account) => (account ? `media/${account}/skills/` : 'skills/')

export function scanSkills(roots) {
  const seen = new Set()
  const skills = []
  for (const { dir: root, account } of roots) {
    let names = []
    try {
      names = fs.readdirSync(root).filter((n) => !n.startsWith('.'))
    } catch {
      continue
    }
    for (const name of names) {
      try {
        const dir = fs.realpathSync(path.join(root, name))
        if (seen.has(dir)) continue
        const { fields, metadata, body } = parseSkill(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'))
        seen.add(dir)
        skills.push({
          name: fields.name || name,
          title: metadata.title || fields.name || name,
          description: fields.description || '',
          type: metadata.type || '',
          output: list(metadata.output),
          platforms: list(metadata.platforms),
          account: ownerOf(metadata.account, keyIn(account)),
          path: dir,
          body,
        })
      } catch {
        // 不是 skill 文件夹
      }
    }
  }
  return skills.sort((a, b) => a.type.localeCompare(b.type, 'zh') || a.title.localeCompare(b.title, 'zh'))
}

/** 改归属：只动 SKILL.md 开头 metadata 里的 account 这一行 */
export function setSkillOwner(roots, dir, owner) {
  const root = roots.find((r) => {
    try {
      return fs.readdirSync(r.dir).some((n) => fs.realpathSync(path.join(r.dir, n)) === dir)
    } catch {
      return false
    }
  })
  if (!root) throw new Error('没有这个 Skill')
  const file = path.join(dir, 'SKILL.md')
  const source = fs.readFileSync(file, 'utf8')
  const m = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?=\r?\n|$)/)
  if (!m) throw new Error('SKILL.md 开头没有信息区，改不了归属')
  const eol = m[0].includes('\r\n') ? '\r\n' : '\n'
  let lines = m[1].split(/\r?\n/)
  let at = lines.findIndex((l) => /^metadata:\s*$/.test(l))
  // metadata 下面缩进的那几行
  const inside = (i) => at >= 0 && i > at && lines.slice(at + 1, i + 1).every((l) => /^\s/.test(l) || !l)
  const indent = (at >= 0 && lines[at + 1]?.match(/^\s+/)?.[0]) || '  '
  lines = lines.filter((l, i) => !(inside(i) && /^\s+account:/.test(l)))
  const value = ownerRecord(owner, keyIn(root.account))
  if (value) {
    if (at < 0) at = lines.push('metadata:') - 1
    lines.splice(at + 1, 0, `${indent}account: ${value}`)
  }
  fs.writeFileSync(file, ['---', ...lines, '---'].join(eol) + source.slice(m[0].length))
}
