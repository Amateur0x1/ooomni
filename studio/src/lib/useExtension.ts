import { useEffect, useState } from 'react'
import { pingXhsExtension } from '@/lib/xhsExtensionBridge'
import { EXTENSION_VERSION } from '@/lib/workspace'

/** checking：还不知道；old：装了，但和这份程序带的不是同一版 */
export type ExtensionState = { status: 'checking' | 'missing' | 'old' | 'ready'; version: string }

/** 没连上就隔几秒再看一次：装好以后页面自己会变，不用刷新 */
export function useExtension(): ExtensionState {
  const [state, setState] = useState<ExtensionState>({ status: 'checking', version: '' })
  useEffect(() => {
    let timer = 0
    let stopped = false
    let misses = 0
    const check = async () => {
      const { installed, version = '' } = await pingXhsExtension()
      if (stopped) return
      misses = installed ? 0 : misses + 1
      const status = installed ? (EXTENSION_VERSION && version !== EXTENSION_VERSION ? 'old' : 'ready') : 'missing'
      // 刚打开页面时插件可能还没醒，一次没回应不算没装
      if (installed || misses > 1) setState((s) => (s.status === status && s.version === version ? s : { status, version }))
      timer = window.setTimeout(check, status === 'ready' ? 15_000 : misses === 1 ? 200 : 2000)
    }
    void check()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [])
  return state
}
