'use client'

import { useState } from 'react'
import { Trash2, ZoomIn } from 'lucide-react'
import { Checkbox } from '~/components/ui/Checkbox'
import { Chip } from '~/components/ui/Chip'
import { KunButton } from '~/components/ui/Button'
import { KunImageCropper } from '~/components/kun/cropper/KunImageCropper'
import { KunImageUploader } from '~/components/kun/cropper/KunImageUploader'
import { EditImageLightbox } from '../components/EditImageLightbox'
import { MediaFrameCard, MediaOverlayPill } from '../components/MediaFrameCard'
import { formatMediaBytes } from '../components/editMediaUtils'
import { useBlobObjectUrl } from '../components/useBlobObjectUrls'
import type { RewriteBannerChange } from './bannerChange'

interface Props {
  // 页面读库得到的现在的封面
  current: string
  // 还没提交的新封面, 由表单 (RewriteGame.tsx) 持有: 它要据此提醒「有没保存的修改」,
  // 并在 PUT /api/edit 成功之后把新封面发出去 (bannerChange.ts 的 applyRewriteBannerChange)
  change: RewriteBannerChange | null
  onChange: (change: RewriteBannerChange | null) => void
  // 提交在途: 新封面已经取走去发, 这期间再换再删的进不了这一次提交
  isLocked: boolean
}

// 重写页的封面图片, 已有游戏换封面的唯一入口 (作品页只展示)。裁剪好的新封面只是记下来, 点「提交」之后
// 才换上; 在那之前现在的封面留在原位、标出来, 新封面可以移除
export const RewriteGameBanner = ({
  current,
  change,
  onChange,
  isLocked
}: Props) => {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const newPreviewUrl = useBlobObjectUrl(change?.image.cropped)

  const slides = [
    { src: current },
    ...(change && newPreviewUrl ? [{ src: newPreviewUrl }] : [])
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">封面图片</h2>

        {change && (
          <Chip size="sm" variant="flat" color="warning">
            待替换
          </Chip>
        )}
      </div>

      <KunImageCropper
        aspect={{ x: 16, y: 9 }}
        description="您的预览图片将会被固定为 1280 × 720 分辨率"
        onComplete={(image) =>
          onChange({ image, discardOld: change?.discardOld ?? false })
        }
      >
        {({ onImageSelect, isLoadingSource }) =>
          change ? (
            <div className="space-y-4">
              <KunImageUploader
                compact
                onImageSelect={onImageSelect}
                isLoading={isLoadingSource}
                isDisabled={isLocked}
                title="重新选择封面图片"
                subtitle="点击、拖放或悬停 Ctrl + V 粘贴以替换下方新封面"
                dragTitle="松开鼠标即可裁剪新封面"
              />

              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <li>
                  <MediaFrameCard
                    src={current}
                    alt="现在的封面"
                    lazy
                    tone="danger"
                    isDimmed
                    badge={
                      <MediaOverlayPill tone="danger">
                        提交后被替换
                      </MediaOverlayPill>
                    }
                    onPreview={() => setLightboxIndex(0)}
                    previewLabel="查看现在的封面大图"
                    meta={
                      <span className="truncate block line-through">
                        现在的封面
                      </span>
                    }
                    actions={
                      <KunButton
                        variant="light"
                        size="sm"
                        startContent={
                          <ZoomIn className="size-3.5" aria-hidden="true" />
                        }
                        onPress={() => setLightboxIndex(0)}
                      >
                        查看
                      </KunButton>
                    }
                  />
                </li>

                <li>
                  <MediaFrameCard
                    src={newPreviewUrl}
                    alt="新的封面"
                    tone="success"
                    badge={
                      <MediaOverlayPill tone="success">
                        提交后换上
                      </MediaOverlayPill>
                    }
                    onPreview={
                      newPreviewUrl ? () => setLightboxIndex(1) : undefined
                    }
                    previewLabel="查看新封面大图"
                    meta={
                      <span className="truncate block font-medium text-foreground">
                        新封面 · {formatMediaBytes(change.image.cropped.size)}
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
                        onPress={() => {
                          setLightboxIndex(null)
                          onChange(null)
                        }}
                      >
                        移除
                      </KunButton>
                    }
                  />
                </li>
              </ul>

              <div className="rounded-xl border border-default-200/80 bg-default-50/40 px-3.5 py-3 dark:bg-default-100/20">
                <Checkbox
                  isSelected={change.discardOld}
                  isDisabled={isLocked}
                  onValueChange={(discardOld) =>
                    onChange({ ...change, discardOld })
                  }
                >
                  换上后立即删除旧封面
                </Checkbox>
                <p className="mt-1 pl-7 text-xs text-default-500">
                  仅在撤下违规图片时勾选；不勾选时旧封面将在宽限期后自动回收
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
              <MediaFrameCard
                src={current}
                alt="现在的封面"
                lazy
                badge={<MediaOverlayPill>现在的封面</MediaOverlayPill>}
                onPreview={() => setLightboxIndex(0)}
                previewLabel="查看现在的封面大图"
              />

              <KunImageUploader
                onImageSelect={onImageSelect}
                isLoading={isLoadingSource}
                isDisabled={isLocked}
                title="更换封面图片"
                subtitle="点击、拖放或悬停 Ctrl + V 粘贴新图"
                dragTitle="松开鼠标即可裁剪新封面"
                className="h-full min-h-44 py-5"
              />
            </div>
          )
        }
      </KunImageCropper>

      <EditImageLightbox
        slides={slides}
        index={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  )
}
