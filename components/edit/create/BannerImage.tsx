'use client'

import { useEffect, useState } from 'react'
import localforage from 'localforage'
import { Chip } from '~/components/ui/Chip'
import { KunImageCropper } from '~/components/kun/cropper/KunImageCropper'
import type { KunImageEditResult } from '~/components/kun/cropper/render'

interface Props {
  errors: string | undefined
}

export const BannerImage = ({ errors }: Props) => {
  const [previewUrl, setPreviewUrl] = useState<string>('')

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  useEffect(() => {
    const fetchData = async () => {
      const localeBannerBlob: Blob | null = await localforage.getItem(
        'kun-touchgal-banner'
      )
      if (localeBannerBlob) {
        setPreviewUrl(URL.createObjectURL(localeBannerBlob))
      }
    }
    fetchData()
  }, [])

  const removeBanner = async () => {
    await localforage.removeItem('kun-touchgal-banner')
    await localforage.removeItem('kun-touchgal-banner-original')
    setPreviewUrl('')
  }

  // 两个键成对写入: 写了一半就两个都删掉, 不留新封面配旧原图; 一个都没写进去时上一对仍然成对,
  // 留着。抛出后裁剪弹窗提示并留着
  const onComplete = async ({ cropped, original }: KunImageEditResult) => {
    const writes = await Promise.allSettled([
      localforage.setItem('kun-touchgal-banner', cropped),
      localforage.setItem('kun-touchgal-banner-original', original)
    ])
    const failed = writes.find((write) => write.status === 'rejected')
    if (failed) {
      if (writes.some((write) => write.status === 'fulfilled')) {
        await Promise.allSettled([
          localforage.removeItem('kun-touchgal-banner'),
          localforage.removeItem('kun-touchgal-banner-original')
        ])
        setPreviewUrl('')
      }
      throw new Error('封面保存失败, 请重试', { cause: failed.reason })
    }
    setPreviewUrl(URL.createObjectURL(cropped))
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-semibold text-foreground">封面图片</h2>
        <Chip size="sm" variant="flat" color="danger">
          必填
        </Chip>
      </div>
      {errors && <p className="text-xs text-danger-500">{errors}</p>}

      <KunImageCropper
        aspect={{ x: 16, y: 9 }}
        previewUrl={previewUrl}
        description="您的预览图片将会被固定为 1280 × 720 分辨率"
        onComplete={onComplete}
        onRemove={removeBanner}
      />
    </div>
  )
}
