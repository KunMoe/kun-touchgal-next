'use client'

import { useEffect, useRef, useState } from 'react'
import { Input } from '~/components/ui/Input'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { KunButton } from '~/components/ui/Button'
import { isKunEnterKey } from '~/utils/kunKeyboard'
import { kunScrollBehavior } from '~/utils/kunMotion'

interface Props {
  total: number
  page: number
  onPageChange: (page: number) => void
  isLoading?: boolean
  disableScrollToTop?: boolean
  // 只有人在这里翻了页才滚回页顶 (缺省是每次加载结束都滚, 改筛选、换关键词也算)。筛选条在列表上方的
  // 页面写这个: 页面一滚, 正开着的年份多选就被关掉, 一次只选得了一个
  scrollOnPageTurnOnly?: boolean
}

export const KunPagination = ({
  total,
  onPageChange,
  page,
  isLoading = false,
  disableScrollToTop = false,
  scrollOnPageTurnOnly = false
}: Props) => {
  const [isEditing, setIsEditing] = useState(false)
  const [inputValue, setInputValue] = useState(String(page))
  const previousLoadingRef = useRef(isLoading)
  // 人翻了页, 那次加载还没结束
  const pageTurnedRef = useRef(false)
  const pageButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setInputValue(String(page))
  }, [page])

  // 靠自己看到 isLoading 由真变假, 所以宿主在加载期间不能把它卸载 (不要写进「加载中 ? 骨架 : 列表」的
  // 列表那一支): 换上来的新实例看不到这一下, 停在页底, 按下的按钮连同焦点也没了
  useEffect(() => {
    const finishedLoading = previousLoadingRef.current && !isLoading
    previousLoadingRef.current = isLoading
    if (!finishedLoading) {
      return
    }
    const isPageTurn = pageTurnedRef.current
    pageTurnedRef.current = false

    if (!disableScrollToTop && (isPageTurn || !scrollOnPageTurnOnly)) {
      // Compatible FireFox Browser, because the render mechanism are difference
      setTimeout(() => {
        window.scrollTo({
          top: 0,
          behavior: kunScrollBehavior()
        })
      }, 0)
    }
  }, [isLoading, disableScrollToTop, scrollOnPageTurnOnly])

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= total) {
      // 输入的就是当前页时不会有加载, 不算翻页
      if (newPage !== page) {
        pageTurnedRef.current = true
      }
      setInputValue(String(newPage))
      onPageChange(newPage)
    }
  }

  // 上一页 / 下一页。翻到首页或末页之后, 按下的那个按钮随即被原生禁用 (isDisabled): 它持着焦点的话
  // 焦点掉到 body, 在弹窗里弹窗就收不到 Esc 了 (弹窗想把焦点放回这个按钮, 放不上去)。趁它还
  // 可用, 先把焦点交给页码按钮
  const handleStep = (newPage: number, pressed: Element) => {
    if (
      (newPage === 1 || newPage === total) &&
      document.activeElement === pressed
    ) {
      pageButtonRef.current?.focus({ preventScroll: true })
    }
    handlePageChange(newPage)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (isKunEnterKey(e)) {
      const newPage = parseInt(inputValue)
      if (!isNaN(newPage) && newPage >= 1 && newPage <= total) {
        handlePageChange(newPage)
        setIsEditing(false)
      }
    } else if (e.key === 'Escape') {
      setInputValue(String(page))
      setIsEditing(false)
    }
  }

  return (
    <div className="inline-flex items-center gap-2 p-2 rounded-2xl">
      <KunButton
        isIconOnly
        aria-label="上一页"
        variant="light"
        color="primary"
        onPress={(e) => handleStep(page - 1, e.target)}
        isDisabled={page <= 1}
        isPending={isLoading}
      >
        <ChevronLeft className="w-4 h-4" />
      </KunButton>

      <div className="flex items-center min-w-[90px] justify-center px-2">
        {isEditing ? (
          <>
            <Input
              type="number"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={() => {
                setInputValue(String(page))
                setIsEditing(false)
              }}
              className="w-20"
              min={1}
              max={total}
              autoFocus
            />{' '}
            / {total}
          </>
        ) : (
          <KunButton
            ref={pageButtonRef}
            onPress={() => setIsEditing(true)}
            variant="bordered"
          >
            {page} / {total}
          </KunButton>
        )}
      </div>

      <KunButton
        isIconOnly
        aria-label="下一页"
        variant="light"
        color="primary"
        onPress={(e) => handleStep(page + 1, e.target)}
        isDisabled={page >= total}
        isPending={isLoading}
      >
        <ChevronRight className="w-4 h-4" />
      </KunButton>
    </div>
  )
}
