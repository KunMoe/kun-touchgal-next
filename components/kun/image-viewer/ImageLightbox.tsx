'use client'

import { useRef } from 'react'
import Lightbox from 'yet-another-react-lightbox'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import Download from 'yet-another-react-lightbox/plugins/download'
import 'yet-another-react-lightbox/styles.css'
import { kunTopLayerProps } from '~/components/kun/toast/topLayer'
import type { Labels } from 'yet-another-react-lightbox'

interface Slide {
  src: string
  width?: number
  height?: number
}

interface Props {
  open: boolean
  slides: Slide[]
  index?: number
  onClose: () => void
}

// 没传的键 yarl 用英文原文。写成 Required: 升级或加插件后多出来的文案, 漏译会编译不过
const LIGHTBOX_LABELS: Required<Labels> = {
  Lightbox: '图片查看器',
  'Photo gallery': '图片列表',
  Carousel: '轮播',
  Slide: '图片',
  '{index} of {total}': '第 {index} 张, 共 {total} 张',
  Previous: '上一张',
  Next: '下一张',
  Close: '关闭',
  'Zoom in': '放大',
  'Zoom out': '缩小',
  Download: '下载图片'
}

export const KunImageLightbox = ({
  open,
  slides,
  index = 0,
  onClose
}: Props) => {
  // 单张图时 yarl 仍会渲染两个禁用态的前后翻页按钮
  const isSingleSlide = slides.length <= 1

  // 关闭后焦点回到打开灯箱的元素。yarl 自己也会还, 但用的是会滚动的 focus(): 图片只露出一截时页面
  // 跳一下, 折叠的评论里更是内部滚走、没有滚动条滚不回来。所以打开时先让它失焦 (yarl 就不去还),
  // 关闭时在这里不带滚动地还
  const openerRef = useRef<Element | null>(null)

  const handleEntering = () => {
    // StrictMode 下会连着进入两次, 第二次时焦点已经移开, 以第一次记下的为准
    openerRef.current ??= document.activeElement
    if (openerRef.current instanceof HTMLElement) {
      openerRef.current.blur()
    }
  }

  const handleExiting = () => {
    if (openerRef.current instanceof HTMLElement) {
      openerRef.current.focus({ preventScroll: true })
    }
    openerRef.current = null
  }

  return (
    <Lightbox
      index={index}
      slides={slides}
      open={open}
      close={onClose}
      on={{ entering: handleEntering, exiting: handleExiting }}
      labels={LIGHTBOX_LABELS}
      plugins={[Zoom, Download]}
      animation={{ fade: 300 }}
      // 图片尺寸勿用 imageProps 撑满 slide: 小图会被放大发糊, Zoom 上限失准,
      // 且 img 盖住留白使背景点击无法关闭; yarl 默认不超过原图, 放大交给 Zoom
      carousel={{
        finite: true,
        preload: 2
      }}
      render={{
        buttonPrev: isSingleSlide ? () => null : undefined,
        buttonNext: isSingleSlide ? () => null : undefined
      }}
      zoom={{
        maxZoomPixelRatio: 3,
        scrollToZoom: true
      }}
      controller={{
        closeOnBackdropClick: true
      }}
      styles={{ container: { backgroundColor: 'rgba(0, 0, 0, .7)' } }}
      // 在弹窗 (components/ui/Modal, 例如重新编辑评论的预览) 里打开时, 灯箱要登记为 react-aria 的上层:
      // 否则在灯箱上按下鼠标会被当成点了弹窗外面, 先把弹窗连同没保存的修改一起关掉
      portal={{ container: kunTopLayerProps }}
    />
  )
}
