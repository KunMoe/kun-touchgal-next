'use client'

import { useEffect } from 'react'

// 水合完成的标记: shoot.mjs 等到它出现才开始截图 (服务端 HTML 先到, 组件的交互状态要等水合)
export const GalleryReady = () => {
  useEffect(() => {
    document.documentElement.dataset.galleryReady = '1'
  }, [])
  return null
}
