'use client'

import { useState } from 'react'
import { KunImage } from '~/components/ui/Image'
import { gameCardBannerSources } from '~/utils/imageVariant'
import type { KunImageProps } from '~/components/ui/Image'

interface Props extends Omit<KunImageProps, 'src' | 'onError'> {
  // game.banner 原样传入 (主图地址, 可以是空串)
  banner: string
}

// 列表与卡片上的作品封面: 取不到就依次回落, 最后是默认图
export const GalgameCardBanner = ({ banner, ...props }: Props) => {
  const [failedCount, setFailedCount] = useState(0)
  const sources = gameCardBannerSources(banner)
  const index = Math.min(failedCount, sources.length - 1)

  return (
    <KunImage
      {...props}
      src={sources[index]}
      onError={() => setFailedCount(index + 1)}
    />
  )
}
