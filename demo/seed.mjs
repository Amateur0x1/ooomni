// 演示用的账号「周末厨房」。名字、作品和数字都是编的，只给录演示视频用。
import fs from 'node:fs'
import path from 'node:path'

const DAY = 86_400_000
const day = (n) => {
  const d = new Date(Date.now() + n * DAY)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const POSTS = [
  { id: 'M01', title: '番茄炒蛋，先炒哪个？', cover: ['番茄炒蛋', '先炒哪个？'], art: 'tomato', at: -20, body: '先炒蛋，盛出来，再炒番茄。\n番茄炒出汁，蛋倒回去，十秒关火。\n\n嫩不嫩，就看最后这十秒。', tags: ['番茄炒蛋', '家常菜', '新手做饭'] },
  { id: 'M02', title: '十分钟葱油拌面', cover: ['十分钟', '葱油拌面'], art: 'noodles', at: -14, body: '小葱擦干，小火慢慢炸到焦黄。\n关火再放酱油和糖，香味一下就出来了。\n\n多炸一罐，能吃一个星期。', tags: ['葱油拌面', '快手晚餐', '一人食'] },
  { id: 'M03', title: '一个人的周末火锅', cover: ['一个人的', '周末火锅'], art: 'pot', at: -8, body: '一口小锅，三样菜，一部电影。\n菜单放在最后一页，照着买就行。', tags: ['一人食', '火锅', '周末'] },
  { id: 'M04', title: '剩米饭的三种吃法', cover: ['剩米饭的', '三种吃法'], art: 'rice', at: -3, body: '蛋炒饭、泡饭、锅巴。\n隔夜饭别扔，它比新饭更好炒。', tags: ['剩饭改造', '蛋炒饭', '省钱做饭'] },
  { id: 'M05', title: '冰箱里只剩两颗鸡蛋', cover: ['冰箱里', '只剩两颗鸡蛋'], art: 'egg', at: 2, body: '加班到九点，冰箱里只剩两颗鸡蛋。\n\n加一碗温水，蒸八分钟，淋一勺酱油。\n嫩得像布丁，配米饭刚刚好。\n\n你家冰箱现在还剩什么？说出来，我来想办法。', tags: ['一人食', '蒸蛋', '下班做饭'] },
]

export const PLATFORMS = {
  xhs: { name: '小红书', id: 'demo-xhs', followers: 3260, k: 1 },
  douyin: { name: '抖音', id: 'demo-douyin', followers: 5180, k: 2.3 },
  bilibili: { name: '哔哩哔哩', id: 'demo-bilibili', followers: 940, k: 0.45 },
}
const VIEWS = { M01: 8200, M02: 15400, M03: 11800, M04: 6900 }

export function seedAccount(home, studio) {
  const root = path.join(home, 'media', 'kitchen')
  const write = (name, data) => {
    const file = path.join(root, name)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, typeof data === 'string' ? data : `${JSON.stringify(data, null, 2)}\n`)
  }
  const now = new Date().toISOString()
  write('account.json', {
    name: '周末厨房',
    platforms: Object.fromEntries(Object.entries(PLATFORMS).map(([k, p]) => [k, { id: p.id, name: '周末厨房', handle: 'weekend-kitchen', avatarUrl: '', followers: p.followers, boundAt: now }])),
  })
  for (const p of POSTS) {
    write(`posts/${p.id}/raw/draft.md`, `# ${p.title}\n\n${p.body}\n`)
    for (const dir of ['xhs', 'douyin', 'bilibili']) write(`posts/${p.id}/${dir}/copy.txt`, `${p.title}\n\n${p.body}\n\n${p.tags.map((t) => `#${t}`).join(' ')}\n`)
  }
  for (const p of POSTS) {
    const one = (dir) => ({ mode: 'video', title: p.title, body: p.body, hashtags: p.tags, coverUrl: `/media/kitchen/posts/${p.id}/${dir}/cover.png` })
    write(`posts/${p.id}/publish.json`, { version: 1, status: p.at < 0 ? 'published' : 'draft', updatedAt: now, xhs: one('xhs'), douyin: one('douyin'), bilibili: one('bilibili') })
  }
  write('schedule.json', {
    version: 1,
    items: [
      ...POSTS.map((p) => ({ id: p.id, title: p.title, kind: '教程', date: day(p.at), time: '18:30', status: p.at < 0 ? 'published' : 'planned', note: '' })),
      { id: 'M06', title: '二十块钱做一桌', kind: '挑战', date: day(5), time: '18:30', status: 'planned', note: '' },
      { id: 'M07', title: '周日备好一周的菜', kind: '教程', date: day(9), time: '10:00', status: 'planned', note: '' },
      { id: 'idea-01', title: '外婆的腌萝卜，要问清楚比例', kind: '', date: '', time: '', status: 'idea', note: '周末打电话问外婆，顺便录音。' },
      { id: 'idea-02', title: '便利店食材能做几道菜', kind: '', date: '', time: '', status: 'idea', note: '限定一家店，限定五十块。' },
    ],
  })

  // 半个月里同步过的数据：越早发的，涨得越慢
  const at = (ago) => {
    const date = new Date(Date.now() - ago * DAY)
    const platforms = {}
    for (const [key, p] of Object.entries(PLATFORMS)) {
      const items = POSTS.filter((x) => x.at < -ago).map((x) => {
        const age = -x.at - ago
        const views = Math.round(VIEWS[x.id] * p.k * (1 - Math.exp(-age / 3)))
        return {
          platform: key, id: `${key}-${x.id}`, title: x.title, publishTime: `${day(x.at)} 18:30`, duration: '00:42', coverUrl: `${studio}/media/kitchen/posts/${x.id}/xhs/cover.png`, sticky: false, auditStatus: 'published', url: '',
          metrics: { views, likes: Math.round(views * 0.061), comments: Math.round(views * 0.006), collects: Math.round(views * 0.034), shares: Math.round(views * 0.009), newFollowers: Math.round(views * 0.004), impressions: views * 7 },
        }
      })
      const followers = Math.round(p.followers * (1 - ago * 0.012))
      platforms[key] = { platform: key, platformName: p.name, scrapedAt: date.toISOString(), sourceUrl: '', accountId: p.id, account: { id: p.id, name: '周末厨房', handle: 'weekend-kitchen', avatarUrl: '', followers }, count: items.length, items }
    }
    return { projectId: 'kitchen', syncedAt: date.toISOString(), platforms }
  }
  for (let ago = 15; ago >= 0; ago -= 1) write(`analytics/snapshots/${at(ago).syncedAt.slice(0, 23).replace(/[:.]/g, '-')}.json`, at(ago))
  write('analytics/latest.json', at(0))
}

const ART = {
  tomato: '<circle cx="250" cy="200" r="150" fill="#e5402f"/><path d="M250 62c-20 22-62 18-88 6 22 34 50 42 88 26 38 16 66 8 88-26-26 12-68 16-88-6z" fill="#3d7a3a"/><ellipse cx="190" cy="150" rx="34" ry="20" fill="#fff" opacity=".35" transform="rotate(-30 190 150)"/><path d="M330 270c60-40 150-10 150 60s-90 90-150 70-60-90 0-130z" fill="#fff"/><circle cx="395" cy="330" r="42" fill="#f8b62b"/>',
  noodles: '<path d="M60 210h400c0 130-80 200-200 200S60 340 60 210z" fill="#f4efe6"/><g fill="none" stroke="#e2a63c" stroke-width="15" stroke-linecap="round"><path d="M90 205c20-70 90-70 100 0M160 205c10-100 110-100 120 0M250 205c10-90 100-90 110 0M330 205c10-60 80-60 95 0"/></g><g stroke="#4b8b3b" stroke-width="12" stroke-linecap="round"><path d="M190 150l26-16M270 128l28 10M350 160l22-14"/></g><path d="M300 190L460 20M330 196L496 40" stroke="#7a3f1d" stroke-width="11" stroke-linecap="round"/>',
  pot: '<path d="M70 200h380v90c0 80-60 120-190 120S70 370 70 290z" fill="#2f3440"/><path d="M20 220h60M440 220h60" stroke="#2f3440" stroke-width="26" stroke-linecap="round"/><ellipse cx="260" cy="200" rx="190" ry="52" fill="#d23c24"/><circle cx="190" cy="196" r="26" fill="#fff3dc"/><circle cx="280" cy="180" r="22" fill="#8bbf5a"/><circle cx="340" cy="208" r="26" fill="#f6c667"/><g fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" opacity=".8"><path d="M190 120c-20-26 20-40 0-70M260 110c-20-26 20-40 0-70M330 120c-20-26 20-40 0-70"/></g>',
  rice: '<path d="M80 220h360c0 120-70 190-180 190S80 340 80 220z" fill="#2c6e8f"/><path d="M90 222c0-90 80-140 170-140s170 50 170 140z" fill="#fffdf7"/><g fill="#eadfc8"><ellipse cx="200" cy="150" rx="15" ry="7"/><ellipse cx="270" cy="125" rx="15" ry="7" transform="rotate(30 270 125)"/><ellipse cx="320" cy="170" rx="15" ry="7" transform="rotate(-20 320 170)"/><ellipse cx="240" cy="190" rx="15" ry="7"/></g><path d="M120 300h280" stroke="#fff" stroke-width="8" opacity=".5"/>',
  egg: '<path d="M60 250C40 130 170 40 280 70s230 90 190 210-150 130-240 120S80 370 60 250z" fill="#fff"/><circle cx="215" cy="225" r="66" fill="#f7a823"/><circle cx="350" cy="255" r="62" fill="#f7a823"/><ellipse cx="195" cy="200" rx="20" ry="12" fill="#fff" opacity=".6"/><ellipse cx="332" cy="232" rx="19" ry="11" fill="#fff" opacity=".6"/>',
}
const BG = { tomato: '#ffd9c7', noodles: '#c9dfb4', pot: '#f6c9a8', rice: '#ffe08a', egg: '#a9d3e8' }

/** 封面是一页网页，录制时用浏览器拍成图片 */
export const coverHtml = (p) => `<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}body{width:900px;height:1200px;background:${BG[p.art]};color:#1d1a16;font-family:"PingFang SC","Noto Sans CJK SC",sans-serif;padding:84px 72px;display:flex;flex-direction:column;justify-content:space-between}h1{font-size:${Math.min(150, 750 / Math.max(...p.cover.map((t) => t.length)))}px;line-height:1.16;font-weight:800;letter-spacing:-.02em}svg{width:720px;align-self:center}</style><h1>${p.cover.join('<br>')}</h1><svg viewBox="0 0 520 430">${ART[p.art]}</svg>`
