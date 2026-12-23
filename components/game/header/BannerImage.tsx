'use client'

import { useCallback, useState } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { bannerVariantUrl } from '~/utils/imageVariant'

const KunImageLightbox = dynamic(
  () =>
    import('~/components/kun/image-viewer/ImageLightbox').then(
      (mod) => mod.KunImageLightbox
    ),
  { ssr: false }
)

interface Props {
  banner: string
  name: string
}

export const BannerImage = ({ banner, name }: Props) => {
  const [isOpen, setIsOpen] = useState(false)
  const [slides, setSlides] = useState<{ src: string }[]>([])

  const openLightbox = useCallback(() => {
    setIsOpen(true)
    setSlides([{ src: banner }])

    const fullBannerUrl = bannerVariantUrl(banner, 'full')
    if (fullBannerUrl === banner) {
      return
    }

    const img = new window.Image()
    img.onload = () => {
      setSlides([{ src: fullBannerUrl }, { src: banner }])
    }
    img.onerror = () => {
      setSlides([{ src: banner }])
    }
    img.src = fullBannerUrl
  }, [banner])

  return (
    <>
      <button
        type="button"
        aria-label="查看封面大图"
        className="group absolute inset-0 size-full cursor-pointer"
        onClick={openLightbox}
      >
        {/* 焦点环画在图片上: 图片铺满按钮, 会盖住按钮自己的 outline; 往里收是因为外层裁切溢出 */}
        <Image
          src={banner}
          alt={name}
          className="object-cover group-focus-visible:outline-2 group-focus-visible:-outline-offset-2 group-focus-visible:outline-focus"
          fill
          sizes="(max-width: 768px) 100vw, 33vw"
          preload
          fetchPriority="high"
          unoptimized
          data-no-lightbox
        />
      </button>

      {isOpen && (
        <KunImageLightbox
          open={isOpen}
          slides={slides}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  )
}
