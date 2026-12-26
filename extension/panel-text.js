export const PLATFORMS = ['xhs', 'douyin', 'wechat', 'bilibili', 'instagram', 'youtube', 'x', 'pinterest']
export const NAMES = { xhs: '小红书', douyin: '抖音', wechat: '公众号', bilibili: 'B站', instagram: 'Instagram', youtube: 'YouTube', x: 'X', pinterest: 'Pinterest' }
export const STATS = [['views', '播放'], ['likes', '点赞'], ['collects', '收藏'], ['comments', '评论'], ['shares', '转发'], ['coins', '投币'], ['danmaku', '弹幕']]
export const formatCount = (n) => (n >= 1e4 ? `${(n / 1e4).toFixed(1).replace(/\.0$/, '')} 万` : n.toLocaleString('zh-CN'))
