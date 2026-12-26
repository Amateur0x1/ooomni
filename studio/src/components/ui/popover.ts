import { useEffect, useLayoutEffect, type RefObject } from 'react'

/** 浮层的位置和收起：显示在最上层，按钮下面放不下就放上面；点外面、外面滚动、改窗口大小就收起。 */
export function usePopover(open: boolean, close: () => void, trigger: RefObject<HTMLElement | null>, panel: RefObject<HTMLElement | null>, { fit = false, maxHeight = 300 } = {}) {
  useLayoutEffect(() => {
    const el = panel.current
    const at = trigger.current?.getBoundingClientRect()
    if (!open || !el || !at) return
    el.showPopover()
    trigger.current?.focus({ preventScroll: true }) // 按键都由按钮接着，Esc 才不会连外面的弹窗一起关
    if (fit) el.style.minWidth = `${at.width}px`
    const gap = 6
    const below = window.innerHeight - at.bottom - gap * 2
    const above = at.top - gap * 2
    const up = el.scrollHeight > below && above > below
    el.style.maxHeight = `${Math.min(maxHeight, Math.max(up ? above : below, 200))}px`
    const box = el.getBoundingClientRect()
    el.style.left = `${Math.max(gap, Math.min(at.left, window.innerWidth - box.width - gap))}px`
    el.style.top = `${Math.max(gap, Math.min(up ? at.top - gap - box.height : at.bottom + gap, window.innerHeight - box.height - gap))}px`
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      el.animate([{ opacity: 0, transform: `translateY(${up ? 4 : -4}px)` }, { opacity: 1, transform: 'none' }], { duration: 120, easing: 'ease-out' })
  }, [open])

  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => {
      const t = e.target
      if (!(t instanceof Node && (panel.current?.contains(t) || trigger.current?.contains(t)))) close()
    }
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('scroll', outside, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('scroll', outside, true)
      window.removeEventListener('resize', close)
    }
  }, [open])
}
