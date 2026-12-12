'use client'

import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore
} from 'react'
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
// next/dynamic 的 ssr: false。
// 分块取不到 (断网、CDN 抖动) 时不抛给 error boundary: 接住它的是路由级的 app/error.tsx, 一个弹窗的
// 分块没取到会把整页换掉。挂着的那个实例改画 failed(props, retry), 画什么由站点声明 (弹窗用
// ./kunLazyDialogFailed)。失败只记在实例上, 持有者不记: preload() 与下一个实例照旧重新 import()。
// 取不到的原因由挂着的实例报给浏览器的错误通道, 预热那一路不报
export interface KunLazyComponent<P extends object> {
  (props: P): ReactElement
  // 幂等, 永不 reject, 返回模块是否就绪。失败不记住: 下一次调用重新 import()
  preload: () => Promise<boolean>
}

interface KunLazyOptions<P extends object> {
  // 分块没到时画什么。写成 props 的函数, 可以画与真组件同形的占位; 它在渲染里被当普通函数调用,
  // 不是组件, 里面不能用 hook
  fallback?: ReactNode | ((props: P) => ReactNode)
  // 这个实例取分块没取到时画什么, 必填: 没有哪个默认的失败界面对弹窗和名片都合适。retry 让这个实例
  // 回到 fallback 再取一次。与 fallback 一样是普通函数调用, 里面不能用 hook
  failed: (props: P, retry: () => void) => ReactNode
}

export const kunLazy = <P extends object>(
  load: () => Promise<ComponentType<P>>,
  { fallback = null, failed }: KunLazyOptions<P>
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
    // 这个实例最近一次取分块没取到。attempt 变了就再取一次
    const [hasFailed, setHasFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const retry = useCallback(() => {
      setHasFailed(false)
      setAttempt((count) => count + 1)
    }, [])

    useEffect(() => {
      if (Component) {
        return
      }
      let cancelled = false
      ensureLoaded().catch((error: unknown) => {
        if (cancelled) {
          return
        }
        // 吞掉之后就没处查了: 模块求值时抛的错也走到这里, 网络面板里连一条失败的请求都没有。照未捕获
        // 异常的路径报出去 (控制台、Next 的错误浮层)。browserslist 里最老的 Chrome 93 / Firefox 90
        // 还没有 reportError
        if (typeof reportError === 'function') {
          reportError(error)
        }
        setHasFailed(true)
      })
      return () => {
        cancelled = true
      }
    }, [Component, attempt])

    const placeholder =
      typeof fallback === 'function' ? fallback(props) : fallback

    // 分块到了就是真组件, 哪怕这个实例自己那一次没取到 (别处的 preload 取到了)
    const content = Component ? (
      <Component {...props} />
    ) : hasFailed ? (
      failed(props, retry)
    ) : (
      placeholder
    )

    // 外层的 Suspense 接住真组件自己的挂起, 不让它外溢到上层边界 (把整块页面换成兜底)
    return <Suspense fallback={placeholder}>{content}</Suspense>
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
