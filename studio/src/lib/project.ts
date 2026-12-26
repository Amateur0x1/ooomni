import avatar from '@/assets/contact-avatar.jpg'
import xhsQr from '@/assets/contact-xhs-qr.png'

/** 开源仓库和作者的联系方式，要改就改这里 */
export const REPO_URL = 'https://github.com/Amateur0x1/ooomni'
export const AUTHOR = { name: '白日梦想猪', avatar, xhsId: '486071655', xhsQr }

export type FeedbackKind = 'bug' | 'idea'

/** 打开就是填好的 issue，由用户自己在 GitHub 上点提交 */
export function issueUrl(kind: FeedbackKind, title: string, detail: string) {
  const system = navigator.userAgent.match(/\(([^)]+)\)/)?.[1].split(';')[0] || '未知'
  const chrome = navigator.userAgent.match(/Chrome\/(\d+)/)?.[1]
  const body = [detail.trim(), kind === 'bug' && `---\n系统：${system}，浏览器：${chrome ? `Chrome ${chrome}` : '其他'}`].filter(Boolean).join('\n\n')
  return `${REPO_URL}/issues/new?${new URLSearchParams({ title: `${kind === 'bug' ? '[问题]' : '[建议]'} ${title.trim()}`, body })}`
}
