'use client'

import { Image } from '@heroui/image'
import { cn } from '~/utils/cn'
import type { ImageProps } from '@heroui/image'

// HeroUI Image 在调用面上有两处陷阱, 都没有报错, 只在生产上露出来:
// 1. img slot 的基础类是 opacity-0, 只有 data-loaded 才把它显出来; 而 use-image 的状态在水合
//    之前一直是 pending。SSR 出来的内容图于是要等水合完成才可见 (LCP 被水合时刻卡住), 水合
//    失败就一直看不见。这里把 opacity-100 垫在调用方的 className 前面, 经 twMerge 顶掉 opacity-0:
//    调用方不写不透明度时图片直接可见 (不再有加载完成时的淡入), 自己写了 opacity-90 之类的照旧生效。
// 2. loading 会一并交给 use-image 的探测图。那是个不在文档里的游离节点, 带着 lazy 时 Chrome
//    不为它发请求, 状态永远停在 loading, onError 也就永不触发, 靠它做的回落 (封面加载失败换
//    默认图) 静默失效。所以类型上不收 loading; 确实要懒加载的图用原生 <img loading="lazy">
export type KunImageProps = Omit<ImageProps, 'loading'>

// alt 单独写出来只是让 jsx-a11y/alt-text 看得见 (它不认展开进来的属性), 值原样交过去
export const KunImage = ({ alt, className, ...props }: KunImageProps) => (
  <Image {...props} alt={alt} className={cn('opacity-100', className)} />
)
