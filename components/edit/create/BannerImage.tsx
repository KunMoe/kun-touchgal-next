'use client'

import { useEffect, useState } from 'react'
import localforage from 'localforage'
import { AlertCircle, Check, Trash2 } from 'lucide-react'
import { Chip } from '~/components/ui/Chip'
import { KunButton } from '~/components/ui/Button'
import { KunImageCropper } from '~/components/kun/cropper/KunImageCropper'
import { KunImageUploader } from '~/components/kun/cropper/KunImageUploader'
import { EditImageLightbox } from '../components/EditImageLightbox'
import { MediaFrameCard, MediaOverlayPill } from '../components/MediaFrameCard'
import { formatMediaBytes } from '../components/editMediaUtils'
import { useBlobObjectUrl } from '../components/useBlobObjectUrls'
import type { KunImageEditResult } from '~/components/kun/cropper/render'

interface Props {
  errors: string | undefined
  // 发布在途 (PublishButton.tsx): 封面已经取走去提交, 游戏建成时本地的封面草稿随即清掉,
  // 这期间再换再删只会给下一个游戏留下一张
  isLocked: boolean
}

export const BannerImage = ({ errors, isLocked }: Props) => {
  const [bannerBlob, setBannerBlob] = useState<Blob | null>(null)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const previewUrl = useBlobObjectUrl(bannerBlob)

  useEffect(() => {
    let cancelled = false
    const fetchData = async () => {
      const localeBannerBlob: Blob | null = await localforage.getItem(
        'kun-touchgal-banner'
      )
      if (!cancelled && localeBannerBlob) {
        setBannerBlob(localeBannerBlob)
      }
    }
    void fetchData()
    return () => {
      cancelled = true
    }
  }, [])

  const removeBanner = async () => {
    await Promise.allSettled([
      localforage.removeItem('kun-touchgal-banner'),
      localforage.removeItem('kun-touchgal-banner-original')
    ])
    setBannerBlob(null)
    setLightboxIndex(null)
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
        setBannerBlob(null)
      }
      throw new Error('封面保存失败, 请重试', { cause: failed.reason })
    }
    setBannerBlob(cropped)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">
              封面图片
            </h2>
            <Chip size="sm" variant="flat" color="danger">
              必填
            </Chip>
          </div>
          <p className="text-xs text-default-500">
            选图后可自由裁剪为 16:9 并进行局部打码，最终输出 1280 × 720
          </p>
        </div>

        {bannerBlob ? (
          <Chip
            size="sm"
            variant="flat"
            color="success"
            startContent={<Check className="size-3.5" aria-hidden="true" />}
          >
            已就绪
          </Chip>
        ) : (
          <span className="hidden rounded-md bg-default-100 px-2 py-1 text-xs text-default-500 sm:inline">
            16:9 · 1280 × 720
          </span>
        )}
      </div>

      {errors && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-danger-300/70 bg-danger/10 px-3 py-2 text-xs text-danger-600 dark:border-danger-500/40 dark:text-danger-500"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{errors}</span>
        </div>
      )}

      <KunImageCropper
        aspect={{ x: 16, y: 9 }}
        description="您的预览图片将会被固定为 1280 × 720 分辨率"
        onComplete={onComplete}
      >
        {({ onImageSelect, isLoadingSource }) =>
          bannerBlob ? (
            <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
              <MediaFrameCard
                src={previewUrl}
                alt="已裁剪的游戏封面"
                badge={<MediaOverlayPill>封面预览 · 16:9</MediaOverlayPill>}
                onPreview={previewUrl ? () => setLightboxIndex(0) : undefined}
                previewLabel="查看封面大图"
                meta={
                  <span className="truncate block">
                    本地草稿 · {formatMediaBytes(bannerBlob.size)}
                  </span>
                }
                actions={
                  <KunButton
                    color="danger"
                    variant="flat"
                    size="sm"
                    startContent={
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    }
                    isDisabled={isLocked}
                    onPress={() => void removeBanner()}
                  >
                    移除
                  </KunButton>
                }
              />

              <KunImageUploader
                onImageSelect={onImageSelect}
                isLoading={isLoadingSource}
                isDisabled={isLocked}
                title="更换封面图片"
                subtitle="点击、拖放或悬停 Ctrl + V 重新选图裁剪"
                dragTitle="松开鼠标即可裁剪新封面"
                className="h-full min-h-40 py-5"
              />
            </div>
          ) : (
            <KunImageUploader
              onImageSelect={onImageSelect}
              isLoading={isLoadingSource}
              isDisabled={isLocked}
              isInvalid={Boolean(errors)}
              title="选择、拖放或悬停 Ctrl + V 粘贴封面图片"
              subtitle="支持 JPG / PNG / WebP / AVIF，选图后自动进入裁剪与打码"
              dragTitle="松开鼠标即可裁剪封面"
            />
          )
        }
      </KunImageCropper>

      <EditImageLightbox
        slides={previewUrl ? [{ src: previewUrl }] : []}
        index={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  )
}
