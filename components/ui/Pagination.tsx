'use client'

import { useEffect, useRef } from 'react'
import { mergeProps, useFocusRing, useHover, usePress } from 'react-aria'
import { cn } from '~/utils/cn'
import { ChevronIcon, EllipsisIcon, ForwardIcon } from './icons'
import {
  KUN_PAGINATION_DOTS_JUMP,
  kunDotsTarget,
  kunPaginationRange
} from './paginationRange'
import { kunScrollWithin } from './scrollWithin'
import { v2Slots } from './v2/engine'
import { v2Pagination } from './v2/pagination.gen'
import type { ReactNode, RefObject } from 'react'

// v2 Pagination (@heroui/pagination 2.2.21 的 use-pagination.ts / pagination.tsx / pagination-item.tsx /
// pagination-cursor.tsx) 换成 react-aria 的 usePress、useHover、useFocusRing 加冻结的 v2 pagination 表
// (无后缀口味: 这里自己写 v2 的 data-hover / data-pressed 等属性)。格子怎么排在 paginationRange.ts。
//
// 照 v2 的几处:
// - 结构是 nav > ul > (cursor span, li...), 每个格子是 role="button" 的 li
// - 当前页的高亮 (cursor) 是 ul 里一个绝对定位的 span, 不是格子自己的背景: 换页时先放大到 1.1 倍平移
//   到新格子 (表里 data-[moving=true] 的 transform 过渡), 300ms 后缩回, 再 300ms 后结束移动。
//   位置要等格子排好之后量 offsetLeft, 所以在 effect 里直接写 style 与 data-moving。首次定位不带过渡,
//   定位之前它是透明的 (表里 data-[moving] 才显形)
// - 换页时把当前页的格子滚到 nav 的起始边 (nav 横向溢出时; 只滚 nav 自己, 不动页面)
//
// 与 v2 不同处:
// - v2 等 IntersectionObserver 报告 nav 进入视口之后才定位 cursor, 每次重新进入视口还会再定位并滚一次
//   nav; 这里在挂载与换页时就定位 (组件目录不自建 IntersectionObserver, 见 kun/inv-list-01), nav 从
//   隐藏变为显示时再定位一次
// - 页数或 siblings 变了也重新定位: v2 的依赖里没有它们, 页码没变时高亮停在旧位置
// - isDisabled 时格子不响应按压并带 aria-disabled, 但留在 Tab 序列里、外观不变 (调用方在加载中传它,
//   焦点不能因此丢掉)。v2 只有 nav 上的半透明与 pointer-events-none, 格子仍能经键盘翻页
// - 读屏文案是中文 (v2 是英文的 "pagination item N" 等)
// - 只受控: page 由调用方持有, 点击只回调 onChange, 调用方同步写回 (v2 另有一份内部页码, 调用方同步
//   写回时两者一致)

// 只收调用点用到的属性, 其余 v2 属性写了编译不过
interface KunPaginationProps {
  total: number
  page: number
  onChange: (page: number) => void
  'aria-label'?: string
  size?: 'sm'
  isCompact?: boolean
  showControls?: boolean
  siblings?: number
  isDisabled?: boolean
}

const CURSOR_TRANSITION_MS = 300

// v2 的 dataAttr: 真为 "true", 否则不写这个属性
const dataAttr = (condition: boolean) => (condition ? 'true' : undefined)

// v2 的 scrollTo: 把格子滚到 nav 的起始边, 再把高亮平移到格子的 offsetLeft
const placeCursor = (
  nav: HTMLElement,
  node: HTMLElement,
  cursorRef: RefObject<HTMLSpanElement | null>,
  timerRef: RefObject<ReturnType<typeof setTimeout> | undefined>,
  animate: boolean
) => {
  if (!cursorRef.current) {
    return
  }
  clearTimeout(timerRef.current)
  kunScrollWithin(node, nav, 'start', 'always')
  const { offsetLeft } = node
  if (!animate) {
    cursorRef.current.setAttribute('data-moving', 'false')
    cursorRef.current.style.transform = `translateX(${offsetLeft}px) scale(1)`
    return
  }
  cursorRef.current.setAttribute('data-moving', 'true')
  cursorRef.current.style.transform = `translateX(${offsetLeft}px) scale(1.1)`
  timerRef.current = setTimeout(() => {
    if (cursorRef.current) {
      cursorRef.current.style.transform = `translateX(${offsetLeft}px) scale(1)`
    }
    timerRef.current = setTimeout(() => {
      cursorRef.current?.setAttribute('data-moving', 'false')
    }, CURSOR_TRANSITION_MS)
  }, CURSOR_TRANSITION_MS)
}

export const Pagination = ({
  total,
  page,
  onChange,
  'aria-label': ariaLabel,
  size,
  isCompact,
  showControls = false,
  siblings,
  isDisabled = false
}: KunPaginationProps) => {
  const navRef = useRef<HTMLElement>(null)
  const cursorRef = useRef<HTMLSpanElement>(null)
  const itemsRef = useRef(new Map<number, HTMLLIElement>())
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const placedPageRef = useRef(page)
  const slots = v2Slots(v2Pagination, {
    size,
    isCompact,
    isDisabled,
    disableAnimation: false,
    disableCursorAnimation: false
  })
  const range = kunPaginationRange({ total, page, siblings, showControls })

  // v2 的 setPage: 钳在 [1, total] 之后回调
  const setPage = (target: number) => {
    onChange(target <= 0 ? 1 : target > total ? total : target)
  }

  // 页码与改变排布的属性变了就重新定位; 页码没变的那几次只就位、不带过渡
  useEffect(() => {
    const animate = page !== placedPageRef.current
    placedPageRef.current = page
    const node = itemsRef.current.get(page)
    if (navRef.current && node) {
      placeCursor(navRef.current, node, cursorRef, timerRef, animate)
    }
  }, [page, total, siblings, isCompact, showControls])

  // 祖先是 display: none 时 (详情页切走后保活的讨论版面板, 评论在切走之后才加载完) 量到的 offsetLeft
  // 都是 0, 那时挂载或换页高亮会停在第一格。nav 从没有盒子变成有盒子时按当前页重新就位, 不带过渡
  // (v2 重新进入视口时也不带)。只看有无盒子: 别的尺寸变化不改变格子在 ul 里的位置
  useEffect(() => {
    const nav = navRef.current
    if (!nav) {
      return
    }
    let hadBox = nav.offsetWidth > 0
    const observer = new ResizeObserver(() => {
      const hasBox = nav.offsetWidth > 0
      const node = itemsRef.current.get(placedPageRef.current)
      if (hasBox && !hadBox && node) {
        placeCursor(nav, node, cursorRef, timerRef, false)
      }
      hadBox = hasBox
    })
    observer.observe(nav)
    return () => observer.disconnect()
  }, [])

  const pageItemRef = (value: number) => (node: HTMLLIElement | null) => {
    if (node) {
      itemsRef.current.set(value, node)
    } else {
      itemsRef.current.delete(value)
    }
  }

  const activeIndex = range.indexOf(page)

  return (
    <nav
      ref={navRef}
      role="navigation"
      aria-label={ariaLabel ?? '分页'}
      data-slot="base"
      data-controls={dataAttr(showControls)}
      data-dots-jump={KUN_PAGINATION_DOTS_JUMP}
      data-total={total}
      data-active-page={page}
      className={slots.base}
    >
      <ul data-slot="wrapper" className={slots.wrapper}>
        <span
          ref={cursorRef}
          aria-hidden="true"
          data-slot="cursor"
          className={slots.cursor}
        >
          {page}
        </span>
        {range.map((value, index) => {
          if (value === 'prev') {
            return (
              <KunPaginationItem
                key="prev"
                slot="prev"
                className={slots.prev}
                label="上一页"
                isDisabled={page === 1}
                isNavDisabled={isDisabled}
                onPress={() => setPage(page - 1)}
              >
                <ChevronIcon />
              </KunPaginationItem>
            )
          }
          if (value === 'next') {
            return (
              <KunPaginationItem
                key="next"
                slot="next"
                className={slots.next}
                label="下一页"
                isDisabled={page === total}
                isNavDisabled={isDisabled}
                onPress={() => setPage(page + 1)}
              >
                <ChevronIcon className={slots.chevronNext} />
              </KunPaginationItem>
            )
          }
          if (value === 'dots') {
            // 当前页之前的省略号往前跳, 之后的往后跳; 悬停或键盘聚焦时换成指向跳转方向的双箭头
            const isBefore = index < activeIndex
            return (
              <KunPaginationItem
                key={`dots${isBefore}`}
                slot="item"
                className={cn(slots.item, 'group')}
                label={`${isBefore ? '向前' : '向后'} ${KUN_PAGINATION_DOTS_JUMP} 页`}
                isNavDisabled={isDisabled}
                onPress={() => setPage(kunDotsTarget(page, total, isBefore))}
              >
                <EllipsisIcon className={slots.ellipsis} />
                <ForwardIcon
                  className={slots.forwardIcon}
                  data-before={dataAttr(isBefore)}
                />
              </KunPaginationItem>
            )
          }
          return (
            <KunPaginationItem
              key={value}
              itemRef={pageItemRef(value)}
              slot="item"
              className={slots.item}
              label={`第 ${value} 页`}
              isActive={value === page}
              isNavDisabled={isDisabled}
              onPress={() => {
                if (value !== page) {
                  setPage(value)
                }
              }}
            >
              {value}
            </KunPaginationItem>
          )
        })}
      </ul>
    </nav>
  )
}

interface KunPaginationItemProps {
  slot: 'item' | 'prev' | 'next'
  className: string
  label: string
  isActive?: boolean
  // 这一格自己不可用 (首页的上一页、末页的下一页): 移出 Tab 序列, 带 data-disabled
  isDisabled?: boolean
  // 整条分页不可用: 只是不响应按压, 焦点与外观都不动
  isNavDisabled: boolean
  onPress: () => void
  itemRef?: (node: HTMLLIElement | null) => void
  children: ReactNode
}

const KunPaginationItem = ({
  slot,
  className,
  label,
  isActive = false,
  isDisabled = false,
  isNavDisabled,
  onPress,
  itemRef,
  children
}: KunPaginationItemProps) => {
  const { pressProps, isPressed } = usePress({
    isDisabled: isDisabled || isNavDisabled,
    onPress
  })
  const { focusProps, isFocused, isFocusVisible } = useFocusRing()
  const { hoverProps, isHovered } = useHover({ isDisabled })
  return (
    <li
      ref={itemRef}
      role="button"
      tabIndex={isDisabled ? -1 : 0}
      aria-label={isActive ? `${label}, 当前页` : label}
      aria-current={dataAttr(isActive)}
      aria-disabled={dataAttr(isDisabled || isNavDisabled)}
      data-disabled={dataAttr(isDisabled)}
      data-active={dataAttr(isActive)}
      data-focus={dataAttr(isFocused)}
      data-hover={dataAttr(isHovered)}
      data-pressed={dataAttr(isPressed)}
      data-focus-visible={dataAttr(isFocusVisible)}
      {...mergeProps(pressProps, focusProps, hoverProps)}
      data-slot={slot}
      className={className}
    >
      {children}
    </li>
  )
}
