'use client'

import dynamic from 'next/dynamic'

const KunImageLightbox = dynamic(
  () =>
    import('~/components/kun/image-viewer/ImageLightbox').then(
      (mod) => mod.KunImageLightbox
    ),
  { ssr: false }
)

export interface EditLightboxSlide {
  src: string
}

interface Props {
  slides: EditLightboxSlide[]
  index: number | null
  onClose: () => void
}

// 编辑页图片预览灯箱: 关闭时不挂载, 点击封面或截图后按当前列表顺序打开
export const EditImageLightbox = ({ slides, index, onClose }: Props) => {
  if (index === null || !slides.length) {
    return null
  }

  return (
    <KunImageLightbox
      open={true}
      slides={slides}
      index={Math.min(Math.max(index, 0), slides.length - 1)}
      onClose={onClose}
    />
  )
}
