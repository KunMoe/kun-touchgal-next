'use client'

import { useEffect, useImperativeHandle, useRef } from 'react'
import {
  ensureKunSiteConfig,
  getKunExternalLinkPolicy
} from '~/store/siteConfigStore'
import { cn } from '~/utils/cn'
import { kunInnerHtml } from '~/utils/kunInnerHtml'
import { resolveKunLinkNavigation } from '~/utils/kunLinkNavigation'
import type { CSSProperties, Ref } from 'react'
import type { KunSafeHtml } from '~/types/content'

interface Props {
  html: KunSafeHtml
  // 追加在固定的 kun-prose kun-prose-compact 之后
  className?: string
  style?: CSSProperties
  // 宿主要量高度、或在内容上挂自己的交互 (简介里的视频) 时, 经它取到这个元素
  ref?: Ref<HTMLDivElement>
}

// 链接在被改写之前的地址。第一次碰到这条链接时记下: 之后 href 已经是跳转页地址,
// 再按当时的设置重算仍要从原地址出发。节点随 innerHTML 重写被丢弃时条目一起回收
const ORIGINAL_HREF = new WeakMap<HTMLAnchorElement, string>()

const closestLink = (target: EventTarget | null, root: HTMLElement) => {
  if (!(target instanceof Element)) {
    return null
  }

  const anchor = target.closest('a[href]')
  return anchor instanceof HTMLAnchorElement && root.contains(anchor)
    ? anchor
    : null
}

// 按此刻的外链策略改写这条链接, 返回它还能不能点
const applyLinkPolicy = (anchor: HTMLAnchorElement) => {
  let original = ORIGINAL_HREF.get(anchor)
  if (original === undefined) {
    // 服务端管线在 data-href 里留了一份原地址; 没有的 (别的来源的 HTML) 取 href 本身
    original =
      anchor.getAttribute('data-href') || anchor.getAttribute('href') || ''
    ORIGINAL_HREF.set(anchor, original)
  }

  const navigation = resolveKunLinkNavigation(
    original,
    getKunExternalLinkPolicy()
  )
  if (!navigation) {
    anchor.removeAttribute('href')
    anchor.removeAttribute('target')
    anchor.removeAttribute('rel')
    return false
  }

  anchor.setAttribute('href', navigation.href)
  if (navigation.openInNewTab) {
    anchor.setAttribute('target', '_blank')
    anchor.setAttribute('rel', 'noopener noreferrer')
  } else {
    anchor.removeAttribute('target')
    anchor.removeAttribute('rel')
  }
  return true
}

// 已净化的富文本 (简介、评论、资源备注) 在页面上唯一的落点, 别处不写 dangerouslySetInnerHTML
// (lint 的 kun/inv-richtext-01)。用户内容里的链接在这里统一接外链设置: 这个组件只渲染这一个
// 元素, 监听随它挂载与卸载, 宿主不需要、也没有办法漏接 (评论的剧透隐藏再揭示、简介 tab 切走
// 再切回都是整个组件重新挂载; 保活的评论与资源面板只是隐藏, 元素与监听都还在)。
// 静态 href 保留原地址, 到交互的那一刻 (按下、右键、聚焦; 点击兜底) 才改写成跳转页或加上新标签:
// 不改 DOM 结构, 链接里的图片与格式都留着, 没有 JS 时链接也还是能用的原地址
export const KunRichText = ({ html, className, style, ref }: Props) => {
  const elementRef = useRef<HTMLDivElement>(null)

  useImperativeHandle(ref, () => elementRef.current as HTMLDivElement, [])

  useEffect(() => {
    const root = elementRef.current
    if (!root) {
      return
    }

    // 外链策略是站点配置, 挂载时就开始取: 等到访客去点链接, 用的多半已是后台的设置
    // (还没取到时按出厂默认改写: 走跳转页, 出厂排除列表里的域名直达)
    void ensureKunSiteConfig()

    const handlePrepare = (event: Event) => {
      const anchor = closestLink(event.target, root)
      if (anchor) {
        applyLinkPolicy(anchor)
      }
    }

    const handleClick = (event: MouseEvent) => {
      const anchor = closestLink(event.target, root)
      if (anchor && !applyLinkPolicy(anchor)) {
        event.preventDefault()
      }
    }

    root.addEventListener('pointerdown', handlePrepare)
    root.addEventListener('contextmenu', handlePrepare)
    root.addEventListener('focusin', handlePrepare)
    root.addEventListener('click', handleClick)

    return () => {
      root.removeEventListener('pointerdown', handlePrepare)
      root.removeEventListener('contextmenu', handlePrepare)
      root.removeEventListener('focusin', handlePrepare)
      root.removeEventListener('click', handleClick)
    }
  }, [])

  return (
    <div
      ref={elementRef}
      className={cn('kun-prose kun-prose-compact', className)}
      style={style}
      dangerouslySetInnerHTML={kunInnerHtml(html)}
    />
  )
}
