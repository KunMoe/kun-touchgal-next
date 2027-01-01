'use client'

import { useState } from 'react'
import { SAFE_MEDIA_PROTOCOLS, sanitizeUserUrl } from '~/utils/safeUrl'
import { isKunActivationKey } from '~/utils/kunKeyboard'
import {
  KUN_VIDEO_PLAY_BADGE_CLASS,
  KUN_VIDEO_PLAY_ICON
} from '~/constants/video'
import { cn } from '~/utils/cn'
import { KunLazyVideoPlayer } from './LazyVideoPlayer'
import type { KeyboardEvent } from 'react'

interface Props {
  // game.pv_link: PV 视频文件的地址
  src: string
}

// 「PV鉴赏」模块: 与简介里的 ::kun-video 同一种点了才挂载的播放器, 外观与行为照
// server/render/remarkKunVideo.ts 的点击占位。那边的占位是注入的 HTML, 由 IntroductionTab 用事件委托
// 换成播放器; 这里是 React 自己的状态。
// 外壳在换上播放器前后必须是同一个元素, 所以它是带 role 的 div 而不是 <button>: 点击 / 回车 / 空格时
// 焦点就在它身上, 之后只是把 tabindex 改成 -1 (不再是 Tab 停靠点), 等播放器挂上来从它手里接走焦点
// (KunVideoPlayer 的 KunVideoFocus)。换成另一个元素的话焦点落回 body, 播放器接走时浏览器会当成
// 键盘聚焦画出焦点环
export const GamePv = ({ src }: Props) => {
  const [isLoaded, setIsLoaded] = useState(false)
  const safeSrc = sanitizeUserUrl(src, SAFE_MEDIA_PROTOCOLS)
  if (!safeSrc) {
    return null
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isKunActivationKey(event)) {
      // 空格默认会滚动页面
      event.preventDefault()
      setIsLoaded(true)
    }
  }

  return (
    <div className="mt-4 space-y-4">
      <h2 className="pt-8 mt-12 text-2xl border-t border-default-200">
        PV鉴赏
      </h2>

      <div
        role={isLoaded ? undefined : 'button'}
        aria-label={isLoaded ? undefined : '加载视频播放器'}
        tabIndex={isLoaded ? -1 : 0}
        onClick={isLoaded ? undefined : () => setIsLoaded(true)}
        onKeyDown={isLoaded ? undefined : handleKeyDown}
        className={cn(
          'group relative w-full aspect-video rounded-xl bg-black text-white shadow-lg',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
          // 播放器接手之后指针交还给它; 圆角它自己会裁, 外壳再裁就把它画在外面的焦点环裁没了
          !isLoaded && 'cursor-pointer overflow-hidden'
        )}
      >
        {isLoaded ? (
          <KunLazyVideoPlayer src={safeSrc} autoPlay />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className={KUN_VIDEO_PLAY_BADGE_CLASS}>
              <svg
                aria-hidden="true"
                fill="currentColor"
                height={KUN_VIDEO_PLAY_ICON.size}
                viewBox={KUN_VIDEO_PLAY_ICON.viewBox}
                width={KUN_VIDEO_PLAY_ICON.size}
              >
                <path d={KUN_VIDEO_PLAY_ICON.path} />
              </svg>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
