'use client'

import { useEffect, useState } from 'react'
import { KunImage } from '~/components/ui/Image'
import { Link } from '~/components/ui/Link'
import { GalleryCells } from '../_gallery/Cells'
import {
  GALLERY_BANNER_SRC,
  GALLERY_BROKEN_SRC,
  GALLERY_FALLBACK_SRC,
  GALLERY_HOLD_SRC
} from './media'
import type { ReactNode } from 'react'
import type { GalleryCase, GalleryGroup } from '../_gallery/Cells'

// 每格一种调用点, src 换成三种之一: 加载完成 (GALLERY_BANNER_SRC)、加载中 (GALLERY_HOLD_SRC, 只给
// 带外层容器的, 那一层画骨架; 以及收藏卡片, 它加载完成前后的不透明度不同, 和资源卡片, 它先露出占位的底色)、加载失败 (GALLERY_BROKEN_SRC,
// 只给写了 onError 的: 调用点在失败后换成默认图, 这里照样换成 GALLERY_FALLBACK_SRC)。只截静态

// 后台 Galgame 列表 (components/admin/galgame/RenderCell.tsx): 表格单元格里, 没有外层盒子
const AdminImage = ({ src }: { src: string }) => (
  <KunImage
    alt="千恋＊万花"
    className="object-cover"
    width={128}
    src={src}
    style={{ aspectRatio: '16/9' }}
  />
)

// 文档页的头图 (components/doc/BlogHeader.tsx): 铺满一个定了宽高比的相对定位盒子
const BlogImage = ({ src }: { src: string }) => (
  <div className="relative aspect-[16/9] w-full overflow-hidden bg-default-100 sm:aspect-[16/7]">
    <KunImage
      removeWrapper
      radius="none"
      alt="TouchGal 帮助文档"
      className="absolute inset-0 block size-full object-cover"
      src={src}
      width="100%"
      height="100%"
    />
  </div>
)

const IMAGE_CLASS_NAME = 'size-full object-cover'

// Galgame 卡片的封面 (components/galgame/Card.tsx)
const CardImage = ({ src }: { src: string }) => {
  const [bannerFailed, setBannerFailed] = useState(false)
  return (
    <div className="relative w-full overflow-hidden bg-default-100">
      <KunImage
        radius="none"
        alt="千恋＊万花"
        className={IMAGE_CLASS_NAME}
        removeWrapper={true}
        src={!bannerFailed ? src : GALLERY_FALLBACK_SRC}
        style={{ aspectRatio: '16/9' }}
        onError={() => setBannerFailed(true)}
      />
    </div>
  )
}

// 封面裁剪的预览 (components/kun/cropper/KunImageCropper.tsx)
const CropImage = ({ src }: { src: string }) => (
  <KunImage
    src={src}
    alt="Cropped image"
    className="object-contain w-full h-auto"
  />
)

// 资源详情页的游戏摘要卡片 (components/patch/resource-detail/GalgameSummaryCard.tsx)
const SummaryImage = ({ src }: { src: string }) => {
  const [bannerFailed, setBannerFailed] = useState(false)
  return (
    <div className="relative aspect-video w-32 shrink-0 bg-default-100 sm:w-48">
      <KunImage
        radius="none"
        removeWrapper
        alt="千恋＊万花"
        className="absolute inset-0 size-full object-cover"
        src={!bannerFailed ? src : GALLERY_FALLBACK_SRC}
        onError={() => setBannerFailed(true)}
      />
    </div>
  )
}

// 外链跳转页的广告图 (components/redirect/Container.tsx)
const RedirectImage = ({ src }: { src: string }) => (
  <div className="w-full max-w-2xl rounded-large">
    <Link isExternal href="https://www.sailingnet.pro/">
      <KunImage alt="TouchGal" src={src} />
    </Link>
  </div>
)

// 收藏夹里的卡片 (components/user/favorite/Card.tsx): 外层与图本身都是 opacity-90
const FavoriteImage = ({ src }: { src: string }) => {
  const [bannerFailed, setBannerFailed] = useState(false)
  return (
    <div className="relative w-full overflow-hidden rounded-t-lg opacity-90">
      <KunImage
        alt="千恋＊万花"
        className="size-full object-cover opacity-90"
        radius="none"
        removeWrapper={true}
        src={!bannerFailed ? src : GALLERY_FALLBACK_SRC}
        style={{ aspectRatio: '16/9' }}
        onError={() => setBannerFailed(true)}
      />
    </div>
  )
}

// 用户主页的资源卡片 (components/user/resource/Card.tsx)
const ResourceImage = ({ src }: { src: string }) => {
  const [bannerFailed, setBannerFailed] = useState(false)
  return (
    <div className="relative w-full sm:h-auto sm:w-40">
      <KunImage
        src={!bannerFailed ? src : GALLERY_FALLBACK_SRC}
        alt="千恋＊万花"
        className="object-cover w-full rounded-lg max-h-52 bg-default-100"
        radius="lg"
        removeWrapper
        style={{ aspectRatio: '16/9' }}
        onError={() => setBannerFailed(true)}
      />
    </div>
  )
}

const loaded: GalleryCase[] = [
  { id: 'i-admin', width: 160, node: <AdminImage src={GALLERY_BANNER_SRC} /> },
  { id: 'i-blog', node: <BlogImage src={GALLERY_BANNER_SRC} /> },
  { id: 'i-card', node: <CardImage src={GALLERY_BANNER_SRC} /> },
  { id: 'i-crop', node: <CropImage src={GALLERY_BANNER_SRC} /> },
  { id: 'i-summary', node: <SummaryImage src={GALLERY_BANNER_SRC} /> },
  { id: 'i-redirect', node: <RedirectImage src={GALLERY_BANNER_SRC} /> },
  { id: 'i-fav', node: <FavoriteImage src={GALLERY_BANNER_SRC} /> },
  { id: 'i-res', node: <ResourceImage src={GALLERY_BANNER_SRC} /> }
].map((item) => ({ width: 320, ...item }))

// 加载中的格子等窗口 load 之后才挂上: 扣住不放的图若在 load 之前进了文档, load 事件会一直等它,
// 页面永远到不了 complete。挂上之前留一个 data-gallery-pending 占位, shoot.mjs 的 pageReady 等它消失
const AfterWindowLoad = ({ children }: { children: ReactNode }) => {
  const [isLoaded, setIsLoaded] = useState(false)
  useEffect(() => {
    if (document.readyState === 'complete') {
      setIsLoaded(true)
      return
    }
    const onLoad = () => setIsLoaded(true)
    window.addEventListener('load', onLoad)
    return () => window.removeEventListener('load', onLoad)
  }, [])
  return isLoaded ? children : <div data-gallery-pending="" />
}

const loading: GalleryCase[] = [
  {
    id: 'i-admin-loading',
    width: 160,
    node: (
      <AfterWindowLoad>
        <AdminImage src={GALLERY_HOLD_SRC} />
      </AfterWindowLoad>
    )
  },
  {
    id: 'i-crop-loading',
    node: (
      <AfterWindowLoad>
        <CropImage src={GALLERY_HOLD_SRC} />
      </AfterWindowLoad>
    )
  },
  {
    id: 'i-redirect-loading',
    node: (
      <AfterWindowLoad>
        <RedirectImage src={GALLERY_HOLD_SRC} />
      </AfterWindowLoad>
    )
  },
  {
    id: 'i-fav-loading',
    node: (
      <AfterWindowLoad>
        <FavoriteImage src={GALLERY_HOLD_SRC} />
      </AfterWindowLoad>
    )
  },
  {
    id: 'i-res-loading',
    node: (
      <AfterWindowLoad>
        <ResourceImage src={GALLERY_HOLD_SRC} />
      </AfterWindowLoad>
    )
  }
].map((item) => ({ width: 320, ...item }))

const failed: GalleryCase[] = [
  { id: 'i-card-error', node: <CardImage src={GALLERY_BROKEN_SRC} /> },
  { id: 'i-summary-error', node: <SummaryImage src={GALLERY_BROKEN_SRC} /> },
  { id: 'i-fav-error', node: <FavoriteImage src={GALLERY_BROKEN_SRC} /> },
  { id: 'i-res-error', node: <ResourceImage src={GALLERY_BROKEN_SRC} /> }
].map((item) => ({ width: 320, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'loaded', title: '加载完成', cases: loaded },
  { key: 'loading', title: '加载中', cases: loading },
  { key: 'error', title: '加载失败 (换成默认图)', cases: failed }
]

export const ImageFamily = () => <GalleryCells family="image" groups={GROUPS} />
