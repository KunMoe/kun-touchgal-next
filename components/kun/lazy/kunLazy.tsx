'use client'

import { Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import type { ComponentType, ReactElement, ReactNode } from 'react'

// 交互之后才挂载的重组件 (弹窗、名片) 的按需加载: 模块持有者加 useSyncExternalStore, 读已经到了的模块
// 不经 Suspense。next/dynamic 与 React.lazy 做不到这一点: lazy 的 loader 在首次渲染时才被调用, 那一刻
// 拿到的 thenable 必然还没完成, 首次挂载必然挂起; 点击 (同步 lane) 与计时器 (默认 lane) 下挂起就提交
// fallback, 之后的揭示是纯 retry lane, 被 React 19 推迟到 fallback 上屏后 300ms (FALLBACK_THROTTLE_MS)。
// 分块预热过、点击后 0 请求也照样是约 310ms。这里命中时同步渲染真组件; 没到时渲染 fallback, 分块到了由
// store 通知 (同步 lane, 不受节流) 换成真组件。
// 同一个模块写一处 dynamic(() => import('x')) 再写一处裸的 import('x') 预热, Turbopack 还会编出两个入口
// 变体, 预热拉下来的那一份渲染时用不上。经 kunLazy 的模块全仓只有 load 里那一处 import(), 预热与渲染
// 共用 (components/__tests__/lazy-preload-single-loader.test.ts)。
// 只管模块怎么加载: 开合、挂载时机、退场动画照旧归调用点。服务端与水合那一遍恒为 fallback, 等价于
// next/dynamic 的 ssr: false
export interface KunLazyComponent<P extends object> {
  (props: P): ReactElement
  // 幂等, 永不 reject, 返回模块是否就绪。失败不记住: 下一次调用重新 import()
  preload: () => Promise<boolean>
}

interface KunLazyOptions<P extends object> {
  // 分块没到时画什么。写成 props 的函数, 可以画与真组件同形的占位; 它在渲染里被当普通函数调用,
  // 不是组件, 里面不能用 hook
  fallback?: ReactNode | ((props: P) => ReactNode)
}

export const kunLazy = <P extends object>(
  load: () => Promise<ComponentType<P>>,
  { fallback = null }: KunLazyOptions<P> = {}
): KunLazyComponent<P> => {
  let component: ComponentType<P> | null = null
  let loading: Promise<ComponentType<P>> | null = null
  const listeners = new Set<() => void>()

  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  const getComponent = () => component
  const getServerComponent = () => null

  // 在途的加载只有一份; 到了之后不再调 load
  const ensureLoaded = () => {
    if (component) {
      return Promise.resolve(component)
    }
    loading ??= new Promise<ComponentType<P>>((resolve) => resolve(load()))
      .then((loaded) => {
        component = loaded
        listeners.forEach((listener) => listener())
        return loaded
      })
      .finally(() => {
        loading = null
      })
    return loading
  }

  const preload = () =>
    ensureLoaded().then(
      () => true,
      () => false
    )

  const KunLazy = (props: P) => {
    const Component = useSyncExternalStore(
      subscribe,
      getComponent,
      getServerComponent
    )
    // 挂着的时候分块取不到: 与 next/dynamic 一样在渲染时抛给最近的 error boundary。记在实例上,
    // 边界重置后重新挂载的实例会再取一次
    const [failure, setFailure] = useState<{ error: unknown } | null>(null)

    useEffect(() => {
      if (Component) {
        return
      }
      let cancelled = false
      ensureLoaded().catch((error: unknown) => {
        if (!cancelled) {
          setFailure({ error })
        }
      })
      return () => {
        cancelled = true
      }
    }, [Component])

    if (failure) {
      throw failure.error
    }

    const placeholder =
      typeof fallback === 'function' ? fallback(props) : fallback

    // 外层的 Suspense 接住真组件自己的挂起, 不让它外溢到上层边界 (把整块页面换成兜底)
    return (
      <Suspense fallback={placeholder}>
        {Component ? <Component {...props} /> : placeholder}
      </Suspense>
    )
  }

  return Object.assign(KunLazy, { preload })
}

// 指针移上来或键盘聚焦时预取, 展开到触发按钮上
export const kunPreloadIntentProps = (target: {
  preload: () => Promise<boolean>
}) => ({
  onPointerEnter: () => {
    void target.preload()
  },
  onFocus: () => {
    void target.preload()
  }
})
