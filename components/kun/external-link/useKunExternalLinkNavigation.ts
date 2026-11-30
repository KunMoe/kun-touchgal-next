'use client'

import { useEffect } from 'react'
import { getKunUserSnapshot } from '~/store/userStore'
import { resolveKunLinkNavigation } from '~/utils/kunLinkNavigation'
import type { RefObject } from 'react'

const getClosestExternalLink = (
  target: EventTarget | null,
  content: HTMLElement
) => {
  if (!(target instanceof Element)) {
    return null
  }

  const anchor = target.closest('a[data-kun-external-link]')
  return anchor instanceof HTMLAnchorElement && content.contains(anchor)
    ? anchor
    : null
}

// 对服务端富文本 (dangerouslySetInnerHTML) 中带 data-kun-external-link 标记的
// 链接做事件委托: 在交互发生前按用户配置把 href 重写为 /redirect 跳转页
export const useKunExternalLinkNavigation = (
  contentRef: RefObject<HTMLElement | null>,
  html: string
) => {
  useEffect(() => {
    const content = contentRef.current
    if (!content) {
      return
    }

    const applyExternalLinkNavigation = (anchor: HTMLAnchorElement) => {
      const href =
        anchor.getAttribute('data-href') || anchor.getAttribute('href')
      const navigation = href
        ? resolveKunLinkNavigation(href, getKunUserSnapshot())
        : null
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

    const handleExternalLinkPrepare = (event: Event) => {
      const anchor = getClosestExternalLink(event.target, content)
      if (anchor) {
        applyExternalLinkNavigation(anchor)
      }
    }

    const handleExternalLinkClick = (event: MouseEvent) => {
      const anchor = getClosestExternalLink(event.target, content)
      if (anchor && !applyExternalLinkNavigation(anchor)) {
        event.preventDefault()
      }
    }

    content.addEventListener('pointerdown', handleExternalLinkPrepare)
    content.addEventListener('contextmenu', handleExternalLinkPrepare)
    content.addEventListener('focusin', handleExternalLinkPrepare)
    content.addEventListener('click', handleExternalLinkClick)

    return () => {
      content.removeEventListener('pointerdown', handleExternalLinkPrepare)
      content.removeEventListener('contextmenu', handleExternalLinkPrepare)
      content.removeEventListener('focusin', handleExternalLinkPrepare)
      content.removeEventListener('click', handleExternalLinkClick)
    }
  }, [contentRef, html])
}
