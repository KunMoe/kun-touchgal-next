'use client'

import { memo, useEffect, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Card, CardBody } from '~/components/ui/Card'
import { Info } from './Info'
import { GameTag } from './Tag'
import { GameCompany } from './Company'
import { GameScreenshots } from './Screenshots'
import { GamePv } from './Pv'
import { KunLazyVideoPlayer } from './LazyVideoPlayer'
import { SAFE_MEDIA_PROTOCOLS, sanitizeUserUrl } from '~/utils/safeUrl'
import { isKunActivationKey } from '~/utils/kunKeyboard'
import { KunRichText } from '~/components/kun/rich-text/KunRichText'
import type { GameIntroduction, GameScreenshot } from '~/types/api/game'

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
  // 截图列表由标签栏持有 (Tabs.tsx): 这个页签切走即卸载, 管理弹窗里的增删要活过它
  screenshots: GameScreenshot[]
  onScreenshotsChange: (screenshots: GameScreenshot[]) => void
}

// 「游戏信息」页签: 游戏介绍、游戏截图、PV鉴赏三个模块, 之后是标签、会社与条目信息。
// 三个模块各有各的数据 (简介正文、game_screenshot、game.pv_link), 不再是简介里的三个小节
export const IntroductionTab = memo(function IntroductionTab({
  intro,
  gameId,
  uid,
  screenshots,
  onScreenshotsChange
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
      root.render(<KunLazyVideoPlayer src={safeSrc} autoPlay />)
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
        <div className="space-y-4">
          <h2 className="text-2xl">游戏介绍</h2>
          <KunRichText
            ref={contentRef}
            html={intro.introduction}
            className="max-w-none"
          />
        </div>

        <GameScreenshots
          gameId={gameId}
          screenshots={screenshots}
          onChange={onScreenshotsChange}
        />

        {intro.pvLink && <GamePv src={intro.pvLink} />}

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
