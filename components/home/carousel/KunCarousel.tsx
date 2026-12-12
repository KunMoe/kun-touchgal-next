'use client'

import { useEffect, useState } from 'react'
import { AnimatePresence, LazyMotion, m } from 'framer-motion'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useKunPrefersReducedMotion } from '~/hooks/useKunReducedMotion'
import { KunDesktopCard } from './DesktopCard'
import { KunMobileCard } from './MobileCard'
import { RandomGalgameButton } from './RandomGalgameButton'
import { KunHomeNavigationItems } from '../NavigationItems'
import type { HomeCarouselMetadata } from './mdx'

interface KunCarouselProps {
  posts: readonly HomeCarouselMetadata[]
}

// 完整版 motion 会把 drag + layout 与 domAnimation 两个特性块静态放进首页入口,
// 水合前多下载 31.6KB gz; 改为 m + 异步 LazyMotion, 特性在水合后空闲期再加载
const loadMotionFeatures = () =>
  import('~/motion/features-max').then((mod) => mod.default)

export const KunCarousel = ({ posts }: KunCarouselProps) => {
  const [currentSlide, setCurrentSlide] = useState(0)
  const [isHovered, setIsHovered] = useState(false)
  const [isKeyboardFocusWithin, setIsKeyboardFocusWithin] = useState(false)
  const [direction, setDirection] = useState(0)
  const [isPageVisible, setIsPageVisible] = useState(true)
  const prefersReducedMotion = useKunPrefersReducedMotion()

  useEffect(() => {
    const handleVisibility = () => {
      const visible =
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'

      setIsPageVisible(visible)

      if (visible) {
        setCurrentSlide((prev) =>
          posts.length > 0
            ? ((prev % posts.length) + posts.length) % posts.length
            : 0
        )
        setDirection(0)
      }
    }
    handleVisibility()

    document.addEventListener('visibilitychange', handleVisibility)
    return () =>
      document.removeEventListener('visibilitychange', handleVisibility)
  }, [posts.length])

  // 有人在用轮播 (鼠标悬停, 或键盘焦点在里面) 时不自动翻页: 翻页会把正聚焦的那张幻灯片卸掉, 焦点掉回 body
  const isInteracting = isHovered || isKeyboardFocusWithin
  // 用户要求减少动态效果时也不自动翻页, 只由人来翻 (订阅着偏好: 中途在系统设置里改了当场生效)
  const isAutoplayOff = isInteracting || prefersReducedMotion

  useEffect(() => {
    if (isAutoplayOff || !isPageVisible || posts.length === 0) {
      return
    }

    const timer = setInterval(() => {
      setDirection(1)
      setCurrentSlide((prev) =>
        posts.length > 0 ? (prev + 1) % posts.length : 0
      )
    }, 5000)

    return () => clearInterval(timer)
  }, [isAutoplayOff, isPageVisible, posts.length])

  useEffect(() => {
    if (posts.length < 2) {
      return
    }

    const preloadRestImages = () => {
      posts.slice(1).forEach((post) => {
        const image = new window.Image()
        image.decoding = 'async'
        image.fetchPriority = 'low'
        image.src = post.banner
      })
    }

    const timeoutId = window.setTimeout(preloadRestImages, 1500)
    return () => window.clearTimeout(timeoutId)
  }, [posts])

  const slideVariants = {
    enter: (direction: number) => ({
      x: direction > 0 ? '100%' : '-100%',
      opacity: 0,
      scale: 0.95
    }),
    center: {
      zIndex: 1,
      x: 0,
      opacity: 1,
      scale: 1
    },
    exit: (direction: number) => ({
      zIndex: 0,
      x: direction < 0 ? '100%' : '-100%',
      opacity: 0,
      scale: 0.95
    })
  }

  const swipeConfidenceThreshold = 10000
  const swipePower = (offset: number, velocity: number) => {
    return Math.abs(offset) * velocity
  }

  const paginate = (newDirection: number) => {
    if (posts.length === 0) {
      return
    }

    setDirection(newDirection)
    setCurrentSlide(
      (prev) => (prev + newDirection + posts.length) % posts.length
    )
  }

  if (posts.length === 0) {
    return (
      <div className="relative h-[300px] overflow-hidden group touch-pan-y flex items-end">
        <div className="absolute inset-0 hidden sm:flex items-center justify-center rounded-2xl border border-default-200 bg-default-50/60 text-default-500">
          暂无可展示的置顶文章
        </div>

        <div className="z-10 w-full py-3 space-y-3 sm:hidden">
          <div className="flex items-center justify-center rounded-2xl border border-default-200 bg-default-50/60 px-4 py-6 text-sm text-default-500">
            暂无可展示的置顶文章
          </div>

          <RandomGalgameButton
            className="shadow-md"
            color="primary"
            variant="flat"
            size="sm"
            fullWidth
          >
            随机一部游戏
          </RandomGalgameButton>

          <div className="grid grid-cols-3 gap-3 sm:hidden sm:gap-6">
            <KunHomeNavigationItems buttonSize="sm" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="relative h-[300px] overflow-hidden group touch-pan-y flex items-end"
      role="region"
      aria-roledescription="轮播"
      aria-label="置顶文章"
      // 自动翻页期间不播报; 不自动翻页的时候 (人在用, 或者开着「减少动态效果」) 翻到的新幻灯片才读给读屏用户
      aria-live={isAutoplayOff ? 'polite' : 'off'}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      // 只认键盘带来的焦点 (:focus-visible): 鼠标点一下圆点或箭头也会让按钮得到焦点, 那不该让轮播停住
      onFocus={(event) =>
        setIsKeyboardFocusWithin(event.target.matches(':focus-visible'))
      }
      onBlur={(event) => {
        // 焦点挪到轮播里的另一个元素不算离开。整个窗口失去焦点 (切到别的窗口) 时浏览器也对聚焦的元素发
        // blur, 但焦点元素没变、人回来时它还在原处, 也不算离开: 算了的话, 人不在的时候翻页会把它卸掉
        if (
          event.currentTarget.contains(event.relatedTarget) ||
          !document.hasFocus()
        ) {
          return
        }

        setIsKeyboardFocusWithin(false)
      }}
    >
      <LazyMotion features={loadMotionFeatures}>
        <AnimatePresence initial={false} custom={direction} mode="sync">
          <m.div
            key={currentSlide}
            role="group"
            aria-roledescription="幻灯片"
            aria-label={`第 ${currentSlide + 1} 张，共 ${posts.length} 张`}
            custom={direction}
            variants={slideVariants}
            initial={direction === 0 ? false : 'enter'}
            animate="center"
            exit="exit"
            transition={{
              x: { type: 'tween', duration: 0.4, ease: 'easeInOut' },
              opacity: { duration: 0.3 },
              scale: { duration: 0.3 }
            }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.7}
            onDragEnd={(_, { offset, velocity }) => {
              const swipe = swipePower(offset.x, velocity.x)

              if (swipe < -swipeConfidenceThreshold) {
                paginate(1)
              } else if (swipe > swipeConfidenceThreshold) {
                paginate(-1)
              }
            }}
            className="absolute w-full h-full cursor-grab active:cursor-grabbing"
          >
            <KunDesktopCard posts={posts} currentSlide={currentSlide} />

            <KunMobileCard posts={posts} currentSlide={currentSlide} />
          </m.div>
        </AnimatePresence>
      </LazyMotion>

      <div className="z-10 w-full py-3 space-y-3 sm:hidden">
        <RandomGalgameButton
          className="shadow-md"
          color="primary"
          variant="flat"
          size="sm"
          fullWidth
        >
          随机一部游戏
        </RandomGalgameButton>

        <div className="grid grid-cols-3 gap-3 sm:hidden sm:gap-6">
          <KunHomeNavigationItems buttonSize="sm" />
        </div>
      </div>

      {/* 左右箭头平时透明: 鼠标悬停、或键盘焦点在轮播里时显示 (否则键盘聚焦到它时连焦点环一起看不见);
          触屏上整个不出 (那里没有悬停, 透明的按钮仍然点得到, 会误翻页), 触屏靠滑动与圆点 */}
      <button
        className="absolute left-2 top-1/2 -translate-y-1/2 bg-background/20 hover:bg-background/40 p-1.5 rounded-full backdrop-blur-sm transition-all opacity-0 group-hover:opacity-100 group-has-focus-visible:opacity-100 pointer-coarse:hidden z-10"
        onClick={() => paginate(-1)}
        aria-label="上一张幻灯片"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <button
        className="absolute right-2 top-1/2 -translate-y-1/2 bg-background/20 hover:bg-background/40 p-1.5 rounded-full backdrop-blur-sm transition-all opacity-0 group-hover:opacity-100 group-has-focus-visible:opacity-100 pointer-coarse:hidden z-10"
        onClick={() => paginate(1)}
        aria-label="下一张幻灯片"
      >
        <ChevronRight className="w-4 h-4" />
      </button>

      <div className="absolute z-10 flex gap-1 -translate-x-1/2 top-[188px] sm:top-[288px] left-1/2">
        {posts.map((_, index) => (
          <button
            key={index}
            className={`w-1.5 h-1.5 rounded-full transition-all ${
              index === currentSlide
                ? 'bg-primary w-4'
                : 'bg-foreground/20 hover:bg-foreground/40'
            }`}
            onClick={() => {
              setDirection(index > currentSlide ? 1 : -1)
              setCurrentSlide(index)
            }}
            aria-label={`跳转到第 ${index + 1} 张幻灯片`}
          />
        ))}
      </div>
    </div>
  )
}
