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
}

export const KunPagination = ({
  total,
  onPageChange,
  page,
  isLoading = false,
  disableScrollToTop = false
}: Props) => {
  const [isEditing, setIsEditing] = useState(false)
  const [inputValue, setInputValue] = useState(String(page))
  const previousLoadingRef = useRef(isLoading)
  const pageButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setInputValue(String(page))
  }, [page])

  useEffect(() => {
    const finishedLoading = previousLoadingRef.current && !isLoading
    previousLoadingRef.current = isLoading

    if (finishedLoading && !disableScrollToTop) {
      // Compatible FireFox Browser, because the render mechanism are difference
      setTimeout(() => {
        window.scrollTo({
          top: 0,
          behavior: kunScrollBehavior()
        })
      }, 0)
    }
  }, [isLoading, disableScrollToTop])

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= total) {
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
