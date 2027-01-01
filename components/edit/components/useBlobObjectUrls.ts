'use client'

import { useEffect, useRef, useState } from 'react'

// 单张 Blob 预览的 object URL: 随 blob 变化创建与撤销
export const useBlobObjectUrl = (blob: Blob | null | undefined): string => {
  const [url, setUrl] = useState('')

  useEffect(() => {
    if (!blob) {
      setUrl('')
      return
    }
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => {
      URL.revokeObjectURL(objectUrl)
    }
  }, [blob])

  return url
}

// 多张 Blob 列表的 object URL 映射: 新增项只为新 Blob 创建 URL、不闪烁已有缩略图,
// 移除项即时撤销, 卸载时全量回收 (含 StrictMode 双重挂载)
export const useBlobObjectUrls = (
  blobs: readonly Blob[]
): ReadonlyMap<Blob, string> => {
  const mapRef = useRef<Map<Blob, string>>(new Map())
  const [urls, setUrls] = useState<ReadonlyMap<Blob, string>>(() => new Map())

  useEffect(() => {
    const active = new Set(blobs)
    const cache = mapRef.current
    let changed = false

    for (const [blob, url] of cache) {
      if (!active.has(blob)) {
        URL.revokeObjectURL(url)
        cache.delete(blob)
        changed = true
      }
    }

    for (const blob of blobs) {
      if (!cache.has(blob)) {
        cache.set(blob, URL.createObjectURL(blob))
        changed = true
      }
    }

    if (changed) {
      setUrls(new Map(cache))
    }
  }, [blobs])

  useEffect(() => {
    const cache = mapRef.current
    return () => {
      for (const url of cache.values()) {
        URL.revokeObjectURL(url)
      }
      cache.clear()
    }
  }, [])

  return urls
}
