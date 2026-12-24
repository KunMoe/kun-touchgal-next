'use client'

import { memo, useEffect, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Card, CardBody } from '~/components/ui/Card'
import dynamic from 'next/dynamic'
import { Info } from './Info'
import { GameTag } from './Tag'
import { GameCompany } from './Company'
import { SAFE_MEDIA_PROTOCOLS, sanitizeUserUrl } from '~/utils/safeUrl'
import { isKunActivationKey } from '~/utils/kunKeyboard'
import { KunRichText } from '~/components/kun/rich-text/KunRichText'
import type { GameIntroduction } from '~/types/api/game'

// 黑底由点击占位的外壳给, 这里只画转圈
const VideoLoadingPlaceholder = () => (
  <div className="absolute inset-0 flex items-center justify-center">
    <div className="size-10 animate-spin rounded-full border-2 border-white/30 border-t-white" />
  </div>
)

// 播放器的分块取回来之前显示占位; 之后的缓冲、出错、被浏览器拦下的自动播放都由播放器自己的界面表示
const KunVideoPlayer = dynamic(
  () =>
    import('~/components/kun/milkdown/plugins/components/video/KunVideoPlayer').then(
      (mod) => mod.KunVideoPlayer
    ),
  { ssr: false, loading: VideoLoadingPlaceholder }
)

const getClosestVideoPlayer = (target: EventTarget | null) => {
  if (!(target instanceof Element)) {
    return null
  }

  const element = target.closest('[data-video-player]')
  return element instanceof HTMLElement ? element : null
}

const scheduleRootUnmount = (root: Root) => {
  window.setTimeout(() => {
    root.unmount()
  }, 0)
}

interface Props {
  intro: GameIntroduction
  gameId: number
  uid?: number
}

export const IntroductionTab = memo(function IntroductionTab({
  intro,
  gameId,
  uid
}: Props) {
  const contentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const content = contentRef.current
    if (!content) {
      return
    }

    const videoRoots = new Map<HTMLElement, Root>()

    const mountVideoPlayer = (element: HTMLElement) => {
      if (
        !content.contains(element) ||
        element.hasAttribute('data-video-loaded')
      ) {
        return
      }

      const src = element.getAttribute('data-src')
      const safeSrc = src ? sanitizeUserUrl(src, SAFE_MEDIA_PROTOCOLS) : null
      if (!safeSrc) {
        return
      }

      const rootElement = document.createElement('div')
      element.setAttribute('data-video-loaded', '')
      // 外壳不再是按钮。tabindex 改成 -1 而不是删掉: 焦点留在外壳上, 等播放器挂上来接走
      // (KunVideoPlayer 的 KunVideoFocus); 删掉的话焦点落回 body, 接走时浏览器会当成键盘聚焦画出焦点环
      element.removeAttribute('role')
      element.removeAttribute('aria-label')
      element.tabIndex = -1
      element.replaceChildren(rootElement)

      const root = createRoot(rootElement)
      videoRoots.set(element, root)
      root.render(<KunVideoPlayer src={safeSrc} autoPlay />)
    }

    const handleVideoClick = (event: MouseEvent) => {
      const element = getClosestVideoPlayer(event.target)
      if (element) {
        mountVideoPlayer(element)
      }
    }

    const handleVideoKeyDown = (event: KeyboardEvent) => {
      if (!isKunActivationKey(event)) {
        return
      }

      const element = getClosestVideoPlayer(event.target)
      if (!element || element.hasAttribute('data-video-loaded')) {
        return
      }

      event.preventDefault()
      mountVideoPlayer(element)
    }

    content.addEventListener('click', handleVideoClick)
    content.addEventListener('keydown', handleVideoKeyDown)

    return () => {
      content.removeEventListener('click', handleVideoClick)
      content.removeEventListener('keydown', handleVideoKeyDown)
      videoRoots.forEach(scheduleRootUnmount)
      videoRoots.clear()
    }
  }, [intro.introduction])

  return (
    <Card className="p-1 sm:p-8">
      <CardBody className="p-4 space-y-6">
        <KunRichText
          ref={contentRef}
          html={intro.introduction}
          className="max-w-none"
        />

        {/* <div className="mt-4">
          <h3 className="mb-4 text-xl font-medium">游戏制作商</h3>
        </div> */}

        {uid && <GameTag gameId={gameId} initialTags={intro.tag} />}

        <GameCompany
          gameId={gameId}
          initialCompanies={intro.company}
          vndbId={intro.vndbId}
          bangumiId={intro.bangumiId}
          steamId={intro.steamId}
          dlsiteCode={intro.dlsiteCode}
        />

        <Info intro={intro} />
      </CardBody>
    </Card>
  )
})
