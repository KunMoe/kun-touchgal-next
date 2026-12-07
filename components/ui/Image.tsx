'use client'

import { Image } from '@heroui/react'
import { cn } from '~/utils/cn'
import type { ImageProps } from '@heroui/react'

// HeroUI Image 在调用面上有两处陷阱, 都没有报错, 只在生产上露出来:
// 1. img slot 的基础类是 opacity-0, 只有 data-loaded 才把它显出来; 而 use-image 的状态在水合
//    之前一直是 pending。SSR 出来的内容图于是要等水合完成才可见 (LCP 被水合时刻卡住), 水合
//    失败就一直看不见。这里把 opacity-100 垫在调用方的 className 前面, 经 twMerge 顶掉 opacity-0:
//    调用方不写不透明度时图片直接可见 (不再有加载完成时的淡入), 自己写了 opacity-90 之类的照旧生效。
// 2. loading 会一并交给 use-image 的探测图。那是个不在文档里的游离节点, 带着 lazy 时 Chrome
//    不为它发请求, 状态永远停在 loading, onError 也就永不触发, 靠它做的回落 (封面加载失败换
//    默认图) 静默失效。所以类型上不收 loading; 确实要懒加载的图用原生 <img loading="lazy">
// 也不收 fallbackSrc: HeroUI 靠 img 停在 opacity-0 露出容器的背景图, 与第 1 条的默认可见相冲突
// (加载失败的破图会盖在回落图上)。要回落图的用 onError 换 src。
// 写成 never 而不只是 Omit: JSX 的展开不做多余属性检查, 展开一个带着 loading 的对象也要过不了 tsc
export type KunImageProps = Omit<ImageProps, 'loading' | 'fallbackSrc'> & {
  loading?: never
  fallbackSrc?: never
}

// alt 单独写出来只是让 jsx-a11y/alt-text 看得见 (它不认展开进来的属性), 值原样交过去。
// 展开之后的两个 undefined 是运行时的那一道: 绕过类型传进来的 loading / fallbackSrc 到不了 HeroUI
export const KunImage = ({ alt, className, ...props }: KunImageProps) => (
  <Image
    {...props}
    alt={alt}
    loading={undefined}
    fallbackSrc={undefined}
    className={cn('opacity-100', className)}
  />
)
