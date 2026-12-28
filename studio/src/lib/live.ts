import { useEffect, useRef, useState } from 'react'

// 有没保存的修改时不自动刷新页面
const unsaved = new Set<string>()
export const isUnsaved = (key: string) => unsaved.has(key)
export function useUnsaved(key: string, dirty: boolean) {
  useEffect(() => {
    if (dirty) unsaved.add(key)
    else unsaved.delete(key)
    return () => void unsaved.delete(key)
  }, [key, dirty])
}

const loadedBuild = () =>
  [...document.scripts].map((s) => new URL(s.src || '/', location.href).pathname.slice(1)).find((p) => /^assets\/index-/.test(p)) || ''

/** 后台断开时返回 offline；重新连上就重新读内容，界面有新版就刷新页面。 */
export function useLive(onReconnect: () => void) {
  const [offline, setOffline] = useState(false)
  const [updateReady, setUpdateReady] = useState(false)
  const refresh = useRef(onReconnect)
  refresh.current = onReconnect

  useEffect(() => {
    let source: EventSource
    let lost = false
    let retry = 0
    const connect = () => {
      source = new EventSource('/api/live')
      source.addEventListener('hello', (e) => {
        const { build } = JSON.parse((e as MessageEvent).data) as { build: string }
        setOffline(false)
        const mine = loadedBuild()
        if (mine && build && build !== mine) {
          if (unsaved.size === 0) return location.reload()
          setUpdateReady(true)
        }
        if (lost) refresh.current()
        lost = false
      })
      source.addEventListener('sync-job', (e) => window.dispatchEvent(new CustomEvent('studio:sync-job', { detail: JSON.parse((e as MessageEvent).data) })))
      source.onerror = () => {
        lost = true
        setOffline(true)
        // 一般浏览器自己会重连；彻底关掉的要重开一条
        if (source.readyState === EventSource.CLOSED) retry = window.setTimeout(connect, 2000)
      }
    }
    connect()
    return () => {
      window.clearTimeout(retry)
      source.close()
    }
  }, [])
  return { offline, updateReady }
}
