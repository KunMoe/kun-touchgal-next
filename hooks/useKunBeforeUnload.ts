import { useEffect } from 'react'

// isDirty 期间刷新、关闭标签页或离开本站时, 由浏览器弹出「离开此网站?」的确认 (文案由浏览器定)。
// 只在确有未保存的修改时才挂监听: 没改过也挂着会白白多问一次, 在部分浏览器里还会让页面进不了 bfcache。
// 拦不住站内的软导航, iOS Safari 不触发这个事件
export const useKunBeforeUnload = (isDirty: boolean) => {
  useEffect(() => {
    if (!isDirty) {
      return
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Chrome / Edge 119 之前只认 returnValue
      event.returnValue = true
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])
}
