'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { KunRichText } from '~/components/kun/rich-text/KunRichText'
import { KunSpoilerGate } from '~/components/kun/SpoilerGate'
import type { PatchComment } from '~/types/api/patch'

interface Props {
  comment: PatchComment
}

const COMMENT_IMAGE_MAX_HEIGHT_REM = 24
const DEFAULT_LINE_HEIGHT_PX = 28
const DEFAULT_COLLAPSED_MAX_HEIGHT =
  COMMENT_IMAGE_MAX_HEIGHT_REM * 16 + DEFAULT_LINE_HEIGHT_PX

const SPOILER_LABELS = {
  reveal: '此评论包含剧透 — 点击显示',
  hide: '剧透评论 — 点击隐藏'
}

export const CommentContent = ({ comment }: Props) => {
  const contentRef = useRef<HTMLDivElement>(null)
  const previousContentRef = useRef(comment.content)
  const [sanitizedContent, setSanitizedContent] = useState(comment.content)
  const [collapsedMaxHeight, setCollapsedMaxHeight] = useState(
    DEFAULT_COLLAPSED_MAX_HEIGHT
  )
  const [isExpanded, setIsExpanded] = useState(false)
  const [isOverflowing, setIsOverflowing] = useState(false)
  const [isSpoilerRevealed, setIsSpoilerRevealed] = useState(false)

  useEffect(() => {
    if (previousContentRef.current === comment.content) {
      return
    }

    previousContentRef.current = comment.content
    setSanitizedContent(comment.content)
    setIsExpanded(false)
  }, [comment.content])

  useEffect(() => {
    setIsSpoilerRevealed(false)
  }, [comment.id, comment.isSpoiler])

  useLayoutEffect(() => {
    if (!contentRef.current) {
      return
    }

    const element = contentRef.current
    const rootFontSize =
      Number.parseFloat(
        window.getComputedStyle(document.documentElement).fontSize
      ) || 16
    const lineHeight =
      Number.parseFloat(window.getComputedStyle(element).lineHeight) ||
      DEFAULT_LINE_HEIGHT_PX
    const nextCollapsedMaxHeight =
      COMMENT_IMAGE_MAX_HEIGHT_REM * rootFontSize + lineHeight

    setCollapsedMaxHeight(nextCollapsedMaxHeight)

    const updateOverflowState = () => {
      // 祖先 display:none 时 (保活的 tab 面板被隐藏) 没有布局盒, 高度量出来是 0: 保留上次
      // 结果, 否则会当成「没有超出」把已展开的评论收起. 不按高度为 0 判, 正文渲染成空时
      // 高度也是 0, 那时该更新
      if (element.getClientRects().length === 0) {
        return
      }
      setIsOverflowing(element.scrollHeight > nextCollapsedMaxHeight + 8)
    }

    const frameId = window.requestAnimationFrame(updateOverflowState)
    const images = Array.from(element.querySelectorAll('img'))
    images.forEach((img) => {
      img.addEventListener('load', updateOverflowState)
    })

    const mutationObserver = new MutationObserver(updateOverflowState)
    mutationObserver.observe(element, { childList: true, subtree: true })

    // 在隐藏的面板里挂载的评论这时还没量过; 面板显示后元素尺寸从 0 变回来, 借此补量,
    // 否则长评论只剩截断而没有展开按钮
    const resizeObserver = new ResizeObserver(updateOverflowState)
    resizeObserver.observe(element)

    return () => {
      window.cancelAnimationFrame(frameId)
      images.forEach((img) => {
        img.removeEventListener('load', updateOverflowState)
      })
      mutationObserver.disconnect()
      resizeObserver.disconnect()
    }
  }, [sanitizedContent, isSpoilerRevealed])

  useEffect(() => {
    if (!isOverflowing) {
      setIsExpanded(false)
    }
  }, [isOverflowing])

  return (
    <KunSpoilerGate
      isSpoiler={comment.isSpoiler}
      isRevealed={isSpoilerRevealed}
      onRevealedChange={setIsSpoilerRevealed}
      labels={SPOILER_LABELS}
    >
      <div className="space-y-2">
        <div className="relative">
          <KunRichText
            ref={contentRef}
            html={sanitizedContent}
            className="kun-comment-content max-w-none overflow-hidden transition-all duration-300 ease-in-out"
            style={
              isExpanded ? undefined : { maxHeight: `${collapsedMaxHeight}px` }
            }
          />

          {isOverflowing && !isExpanded && (
            <div className="pointer-events-none absolute bottom-0 left-0 h-12 w-full bg-gradient-to-t from-content1 to-transparent" />
          )}
        </div>

        {isOverflowing && (
          <KunButton
            variant="light"
            color="primary"
            className="mt-1 px-2 py-1 text-sm"
            onPress={() => setIsExpanded((prev) => !prev)}
          >
            {isExpanded ? (
              <>
                <ChevronUp className="mr-1 size-4" />
                收起评论
              </>
            ) : (
              <>
                <ChevronDown className="mr-1 size-4" />
                展开评论
              </>
            )}
          </KunButton>
        )}
      </div>
    </KunSpoilerGate>
  )
}
