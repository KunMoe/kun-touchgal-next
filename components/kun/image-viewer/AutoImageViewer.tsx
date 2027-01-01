'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { useMounted } from '~/hooks/useMounted'
import { isKunActivationKey } from '~/utils/kunKeyboard'

// 只接管用户内容里的图片 (简介 / 评论 / 资源备注 / 评论预览, 均为 kun-prose-compact
// 容器) 与写明 data-kun-lightbox 的容器 (作品页的游戏截图), 头像、游戏卡片等界面图片不接管
const shouldSkipLightbox = (img: HTMLImageElement) => {
  return (
    !img.closest('.kun-prose-compact, [data-kun-lightbox]') ||
    Boolean(img.closest('[data-no-lightbox], .yarl__portal'))
  )
}

// 页面上显示的是小图、另有大图的图片 (作品页的游戏截图), 在 <img> 上用 data-kun-lightbox-src 写明大图的
// 地址。用户内容写不出这个属性 (server/render/sanitizeSchema.ts 是白名单)
const lightboxSlideOf = (img: HTMLImageElement) => {
  const full = img.dataset.kunLightboxSrc
  // 另有大图时不带尺寸: 量到的是小图的, 带上的话灯箱按它封顶, 大图就显示成小图那么大
  return full
    ? { src: full }
    : {
        src: img.currentSrc || img.src,
        width: img.naturalWidth,
        height: img.naturalHeight
      }
}

const KunImageLightbox = dynamic(
  () =>
    import('~/components/kun/image-viewer/ImageLightbox').then(
      (mod) => mod.KunImageLightbox
    ),
  { ssr: false }
)

export const KunAutoImageViewer = () => {
  const [lightbox, setLightbox] = useState<{
    slides: ReturnType<typeof lightboxSlideOf>[]
    index: number
  } | null>(null)
  const isMounted = useMounted()

  useEffect(() => {
    if (!isMounted) {
      return
    }

    // 弱引用: 评论翻页、切 tab 卸载掉的图片不该被它留在内存里
    const processedImages = new WeakSet<HTMLImageElement>()
    const controller = new AbortController()
    const { signal } = controller

    const openLightbox = (current: HTMLImageElement) => {
      // 点击时按文档顺序 (即页面上从左到右、从上到下) 取当前可见的图片; 按 load
      // 先后累积会被懒加载与网速打乱, 还会混入已卸载的和隐藏 tab 面板里的图片
      const targets = Array.from(document.querySelectorAll('img')).filter(
        (img) => processedImages.has(img) && img.getClientRects().length > 0
      )
      setLightbox({
        slides: targets.map(lightboxSlideOf),
        index: targets.indexOf(current)
      })
    }

    const claimImage = (img: HTMLImageElement) => {
      processedImages.add(img)
      img.style.cursor = 'pointer'
      img.addEventListener('click', () => openLightbox(img), { signal })

      // 链接里的图片不给键盘入口: 链接自己已经是 Tab 停靠点, 按钮不能再套在里面
      if (img.closest('a[href], button')) {
        return
      }

      img.tabIndex = 0
      img.setAttribute('role', 'button')
      img.setAttribute(
        'aria-label',
        img.alt ? `查看大图: ${img.alt}` : '查看大图'
      )
      img.addEventListener(
        'keydown',
        (event) => {
          if (isKunActivationKey(event)) {
            // 空格默认会滚动页面
            event.preventDefault()
            openLightbox(img)
          }
        },
        { signal }
      )
    }

    const checkImageDimensions = (img: HTMLImageElement) => {
      if (shouldSkipLightbox(img)) {
        return
      }

      // 按原图尺寸筛掉表情等小图; 渲染尺寸随视口缩放, 手机上 16:9 截图高度不足 200。
      // 写明了大图的不筛: 量到的是小图, 横幅比例的截图缩成小图之后高度不到 200
      if (
        img.dataset.kunLightboxSrc ||
        (img.naturalWidth >= 200 && img.naturalHeight >= 200)
      ) {
        if (!processedImages.has(img)) {
          claimImage(img)
        }
      }
    }

    const processImage = (img: HTMLImageElement) => {
      if (img.complete) {
        checkImageDimensions(img)
        return
      }

      img.addEventListener('load', () => checkImageDimensions(img), {
        once: true,
        signal
      })
    }

    const collectImages = (node: Node) => {
      if (node instanceof HTMLImageElement) {
        return [node]
      }

      if (node instanceof Element) {
        return Array.from(node.querySelectorAll('img'))
      }

      return []
    }

    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          collectImages(node).forEach(processImage)
        })
      })
    })

    document.querySelectorAll('img').forEach((img) => {
      processImage(img)
    })

    observer.observe(document.body, {
      childList: true,
      subtree: true
    })

    return () => {
      observer.disconnect()
      controller.abort()
    }
  }, [isMounted])

  if (!lightbox) {
    return null
  }

  return (
    <KunImageLightbox
      index={lightbox.index}
      slides={lightbox.slides}
      open={true}
      onClose={() => setLightbox(null)}
    />
  )
}
