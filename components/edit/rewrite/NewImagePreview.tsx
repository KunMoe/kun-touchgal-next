'use client'

import { useEffect, useState } from 'react'

// 还没上传的图片 (新封面、新截图) 的预览: object URL 随这张图存活, 换图或卸载时撤销
export const NewImagePreview = ({
  image,
  alt
}: {
  image: Blob
  alt: string
}) => {
  const [url, setUrl] = useState('')

  useEffect(() => {
    const objectUrl = URL.createObjectURL(image)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [image])

  return url ? (
    <img src={url} alt={alt} className="object-contain size-full" />
  ) : null
}
