import { useEffect, useEffectEvent, useRef } from 'react'

// 切回这个页面时补取一次, 距上次不满 minIntervalMs 就不取。没有定时器: 页面一直开在前台时不会自己
// 更新。间隔从挂载算起 (那时手里的数据是刚取的), 所以正常进入页面不多发请求。
// path 给了的话, 它变化时也按同一个间隔检查一次 (顶栏跨软导航一直挂着, 只靠切回页面等不到);
// 变成 undefined 不检查
export const useKunRefreshOnVisible = (
  minIntervalMs: number,
  refresh: () => void,
  path?: string
) => {
  const lastAtRef = useRef(0)
  const check = useEffectEvent(() => {
    const now = Date.now()
    if (now - lastAtRef.current < minIntervalMs) {
      return
    }
    lastAtRef.current = now
    refresh()
  })

  // 排在 path 的 effect 之前: 挂载时先记下时刻, 那一次检查才是空操作
  useEffect(() => {
    lastAtRef.current = Date.now()
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        check()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () =>
      document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])

  useEffect(() => {
    if (path !== undefined) {
      check()
    }
  }, [path])
}
