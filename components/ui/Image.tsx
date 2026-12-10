'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { useIsSSR } from 'react-aria'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Image } from './v2/image.gen'
import type { CSSProperties } from 'react'

// v2 Image (use-image.ts / image.tsx + @heroui/use-image) 换成普通元素 + 冻结的 v2 类名表, 外加原来
// 这个适配层的两条规则。客户端模块: 加载状态与失败回调都要 hook。
// 1. 内容图默认可见: img 槽位的基础类是 opacity-0, 只有 data-loaded 才把它显出来, 而加载状态在水合
//    之前一直是 pending。SSR 出来的内容图于是要等水合完成才可见 (LCP 被水合时刻卡住), 水合失败就
//    一直看不见。这里把 opacity-100 垫在调用方的 className 前面, 经 twMerge 顶掉 opacity-0: 调用方
//    不写不透明度时图片直接可见 (不再有加载完成时的淡入); 自己写了 opacity-90 之类的, 加载完成之前
//    照它, 加载完成之后照 v2 由 data-loaded 的不透明度 1 盖过 (属性选择器的优先级更高)。
// 2. 不收 loading: v2 把它一并交给游离的探测图 (见 useImageStatus), 带着 lazy 时 Chrome 不为游离
//    的图发请求, 状态永远停在 loading, onError 也就永不触发, 靠它做的回落 (封面加载失败换默认图)
//    静默失效。确实要懒加载的图用原生 <img loading="lazy">。
// 也不收 fallbackSrc: v2 靠 img 停在 opacity-0 露出容器的背景图, 与第 1 条的默认可见相冲突 (加载
// 失败的破图会盖在回落图上)。要回落图的用 onError 换 src。
// 两者写成 never: JSX 的展开不做多余属性检查, 展开一个带着 loading 的对象也要过不了 tsc; 运行时只取
// 下面列出的属性, 绕过类型传进来的也到不了 img。
// 其余只收调用点用到的属性 (radius 只有 none / lg, 没有 isZoomed、isBlurred、shadow、classNames 等)
export interface KunImageProps {
  src?: string
  alt?: string
  className?: string
  style?: CSSProperties
  width?: number | string
  height?: number | string
  radius?: 'none' | 'lg'
  removeWrapper?: boolean
  onError?: () => void
  loading?: never
  fallbackSrc?: never
}

type ImageStatus = 'pending' | 'loading' | 'loaded' | 'failed'

// 照 v2 的 use-image: 服务端与水合那一遍恒为 pending, 不探测; 之后每个 src 建一个游离的探测图,
// 已经在缓存里 (complete 且有宽度) 当场 loaded, 否则 loading, 再由探测图的 load / error 推进, 失败时
// 调 onError。失败回调走探测图而不是页面上的 <img>: React 不重放水合之前就已发生的 img error 事件,
// 水合之后才建的探测图两条路径 (水合之前 404、之后 404) 都接得住。
// 与 v2 的一处不同: v2 的探测按 [src, onError, ...] 重建, 调用点的 onError 都是内联箭头函数, 父组件
// 每次重渲染都重建一次探测图; 加载途中重建出来的探测图挂不上 load / error 回调 (v2 挂回调的 effect 以
// 渲染时读到的探测图为依赖, 状态没变就不再渲染)。实测加载途中父组件重渲染 5 次, 排在连接队列里的图
// 晚一个请求周期才显示加载完成。这里只按 src 重建, 回调取最新的那一个
const useImageStatus = (src: string | undefined, onError?: () => void) => {
  const isSSR = useIsSSR()
  const [status, setStatus] = useState<ImageStatus>('pending')
  const onErrorRef = useRef(onError)

  useLayoutEffect(() => {
    onErrorRef.current = onError
  })

  useLayoutEffect(() => {
    if (isSSR) {
      return
    }
    if (!src) {
      setStatus('pending')
      return
    }
    const probe = new Image()
    probe.onload = () => setStatus('loaded')
    probe.onerror = () => {
      setStatus('failed')
      onErrorRef.current?.()
    }
    probe.src = src
    setStatus(probe.complete && probe.naturalWidth ? 'loaded' : 'loading')
    return () => {
      probe.onload = null
      probe.onerror = null
    }
  }, [isSSR, src])

  return status
}

const toCssSize = (value: number | string) =>
  typeof value === 'number' ? `${value}px` : value

export const KunImage = ({
  src,
  alt,
  className,
  style,
  width,
  height,
  radius,
  removeWrapper = false,
  onError
}: KunImageProps) => {
  const status = useImageStatus(src, onError)
  const isLoaded = status === 'loaded'
  // v2: 没有 fallbackSrc 时不关骨架, 加载中 (水合之后、探测完成之前) 外层容器画骨架
  const slots = v2Slots(v2Image, {
    radius,
    showSkeleton: status === 'loading',
    disableAnimation: false
  })

  // 属性的先后照 v2 (服务端标记逐字可比)。height 有值时 v2 另写一份行内高度 (img 默认 height: auto)
  const img = (
    <img
      src={src}
      data-loaded={isLoaded ? 'true' : undefined}
      className={cn(slots.img, 'opacity-100', className)}
      alt={alt}
      width={width}
      height={height}
      style={{ ...(height ? { height: toCssSize(height) } : {}), ...style }}
    />
  )

  if (removeWrapper) {
    return img
  }

  // v2 在没有 fallbackSrc、不关骨架时恒套一层容器 (容器里开头那个空格也照 v2), 最大宽度取 width,
  // 没写 width 时是 fit-content
  return (
    <div
      className={slots.wrapper}
      style={{ maxWidth: width ? toCssSize(width) : 'fit-content' }}
    >
      {' '}
      {img}
    </div>
  )
}
