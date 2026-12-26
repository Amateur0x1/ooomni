import { flushSync } from 'react-dom'

/** 弹簧阻尼曲线，写成 CSS linear()。damping 越小弹得越多，1 就不回弹。 */
function springEasing(damping: number): string {
  const w = 1 // 自然频率归一，只看形状
  const end = 6.2 / damping // 到这里基本停稳
  const wd = w * Math.sqrt(Math.max(1e-6, 1 - damping ** 2))
  const at = (t: number) => 1 - Math.exp(-damping * w * t) * (Math.cos(wd * t) + ((damping * w) / wd) * Math.sin(wd * t))
  const n = 48
  return `linear(${Array.from({ length: n + 1 }, (_, i) => (i === n ? 1 : at((i / n) * end)).toFixed(4)).join(',')})`
}
const CARD = springEasing(0.6)
const PAGE = springEasing(0.86)
const PANEL = springEasing(0.99)

const running = new Set<Animation>()
function play(el: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
  const a = el.animate(frames, { fill: 'backwards', ...options })
  running.add(a)
  a.onfinish = a.oncancel = () => running.delete(a)
}

/** 最外层的卡片，只管屏幕附近的 */
function visibleCards(): Element[] {
  return [...document.querySelectorAll('main .bg-card')].filter((el) => {
    if (el.parentElement?.closest('.bg-card, dialog, [role="dialog"]')) return false
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.bottom > -200 && r.top < innerHeight + 200
  })
}

/** 让布局立刻变，再让侧边栏、页面和卡片从原来的位置弹到新位置。 */
export function springLayout(change: () => void) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !CSS.supports('transition-timing-function', 'linear(0, 1)')) {
    change()
    return
  }
  const root = document.documentElement
  const page = document.querySelector('main > div')
  const panel = document.querySelector('[data-sidebar]')
  const cards = visibleCards()
  // 上一次还没停下也没关系，从现在看到的位置接着走
  const first = new Map(cards.map((el) => [el, el.getBoundingClientRect()]))
  const pageFirst = page?.getBoundingClientRect()
  const panelFirst = panel?.getBoundingClientRect().width
  const anchor = scrollY > 8 ? cards.find((el) => first.get(el)!.bottom > 80) : undefined

  root.style.overflowAnchor = 'none'
  running.forEach((a) => a.cancel())
  flushSync(change)
  // 卡片变宽会变高，正在看的那张不能跑掉
  if (anchor) scrollBy({ top: anchor.getBoundingClientRect().top - first.get(anchor)!.top, behavior: 'instant' })
  const last = new Map(cards.map((el) => [el, el.getBoundingClientRect()]))
  const pageLast = page?.getBoundingClientRect()
  const panelLast = panel?.getBoundingClientRect().width

  const pageDx = pageFirst && pageLast ? pageFirst.left - pageLast.left : 0
  if (page && pageDx) play(page, [{ transform: `translateX(${pageDx}px)` }, { transform: 'none' }], { duration: 620, easing: PAGE })
  if (panel && panelFirst && panelLast && panelFirst !== panelLast)
    play(panel, [{ width: `${panelFirst}px` }, { width: `${panelLast}px` }], { duration: 480, easing: PANEL })
  cards.forEach((el, i) => {
    const a = first.get(el)!
    const b = last.get(el)!
    if (!el.isConnected || !b.width) return
    const dx = a.left - b.left - pageDx
    const dy = a.top - b.top
    const scale = a.width / b.width
    if (Math.abs(dx) + Math.abs(dy) < 0.5 && Math.abs(scale - 1) < 0.002) return
    play(
      el,
      [{ transform: `translate(${dx}px, ${dy}px) scale(${scale})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }],
      { duration: 820, delay: Math.min(i * 14, 140), easing: CARD },
    )
  })
  requestAnimationFrame(() => requestAnimationFrame(() => root.style.removeProperty('overflow-anchor')))
}
