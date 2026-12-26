// 手动新建一条作品：建好文件夹和稿子，同时记进排期（没日期就在选题池里）
import fs from 'node:fs'
import path from 'node:path'

const NUMBER = /^M(\d+)$/

/** schedule: { read(id), update(id, { item, replace }) }；renameForecast(id, from, to) */
export function createPosts({ mediaRoot, schedule, renameForecast = () => {} }) {
  return function newPost({ projectId, title, note = '', from = '' }) {
    const root = path.join(mediaRoot, String(projectId))
    if (!/^[\w-]+$/.test(String(projectId || '')) || !fs.existsSync(root)) throw new Error('账号不存在')
    const plans = schedule.read(projectId)
    const plan = from ? plans.find((i) => i.id === from) : null
    if (from && !plan) throw new Error('这条选题已经不在了，刷新后再选')
    const name = String(title || plan?.title || '').replace(/\s+/g, ' ').trim().slice(0, 100)
    if (!name) throw new Error('标题不能为空')
    const text = String(note || '').trim()

    const postsDir = path.join(root, 'posts')
    fs.mkdirSync(postsDir, { recursive: true })
    const used = [...fs.readdirSync(postsDir), ...plans.map((i) => i.id)].map((id) => Number(String(id).match(NUMBER)?.[1] || 0))
    // 排期里已经编过号的沿用原来的号，其余接着往后排
    const id = NUMBER.test(plan?.id || '') ? plan.id : `M${String(Math.max(0, ...used) + 1).padStart(2, '0')}`
    const dir = path.join(postsDir, id)
    try {
      fs.mkdirSync(dir) // 已经有了就停下，不碰里面的东西
    } catch (e) {
      if (e.code === 'EEXIST') throw new Error(`${id} 已经有作品了，直接打开它就行`)
      throw e
    }
    try {
      fs.mkdirSync(path.join(dir, 'raw'))
      fs.writeFileSync(path.join(dir, 'raw', 'draft.md'), `# ${id}｜${name}\n\n> 状态：制作中\n${text ? `\n${text}\n` : ''}`)
      schedule.update(projectId, {
        replace: plan?.id,
        item: { date: '', time: '18:00', kind: '', ...plan, id, title: name, note: text || plan?.note || '', status: ['ready', 'published'].includes(plan?.status) ? plan.status : 'making' },
      })
    } catch (e) {
      fs.rmSync(dir, { recursive: true, force: true }) // 刚建的，里面只有上面这份稿子
      throw e
    }
    if (plan && plan.id !== id) renameForecast(projectId, plan.id, id)
    return id
  }
}
