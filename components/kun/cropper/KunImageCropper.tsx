'use client'

import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { KunButton } from '~/components/ui/Button'
import { useDisclosure } from '~/components/ui/useDisclosure'
import { KunImage } from '~/components/ui/Image'
import { KunImageUploader } from './KunImageUploader'
import { KunImageCropperModal } from './KunImageCropperModal'
import { KunImageMosaicModal } from './KunImageMosaicModal'
import { loadEditSource, releaseKunCanvas } from './render'
import type { ReactNode } from 'react'
import type { KunEditSource, KunImageEditResult } from './render'
import type { KunAspect } from './types'

export interface KunImageCropperRenderProps {
  onImageSelect: (dataUrl: string) => void
  isLoadingSource: boolean
}

interface Props {
  aspect?: KunAspect
  description?: string
  // 预览由调用方受控: 它持有提交出去的那一份结果
  previewUrl?: string
  // 唯一的提交出口, 只在「裁剪图片」时调用一次; 抛错即视为没有提交, 弹窗留着
  onComplete: (result: KunImageEditResult) => Promise<void> | void
  onRemove?: () => void
  // 自定义入口与预览排布; 不传时回落到默认上传框 + 预览
  children?: (props: KunImageCropperRenderProps) => ReactNode
}

// 编辑会话的持有者: 会话按图片源存活 (每选一次文件一个新 id), 不按组件挂载期存活
export const KunImageCropper = ({
  aspect,
  description,
  previewUrl,
  onComplete,
  onRemove,
  children
}: Props) => {
  const [source, setSource] = useState<KunEditSource | null>(null)
  const [isLoadingSource, setIsLoadingSource] = useState(false)
  const latestIdRef = useRef(0)
  const {
    isOpen: isOpenCropper,
    onOpen: onOpenCropper,
    onClose: onCloseCropper
  } = useDisclosure()
  const {
    isOpen: isOpenMosaic,
    onOpen: onOpenMosaic,
    onClose: onCloseMosaic
  } = useDisclosure()

  // 打码回灌的 object URL 在换源或卸载时撤销 (选文件得到的是 data URL, 不用撤销)
  const sourceUrl = source?.url
  useEffect(() => {
    return () => {
      if (sourceUrl?.startsWith('blob:')) {
        URL.revokeObjectURL(sourceUrl)
      }
    }
  }, [sourceUrl])

  // 被换下的打码画布 (每张 3840 级约 33 MB) 及时归还: iOS Safari 按总面积限制 canvas 内存。
  // 换下时没有在途的渲染: 裁剪在途时打码入口是锁住的, 选新文件要先关掉裁剪弹窗
  const drawable = source?.drawable
  useEffect(() => {
    return () => {
      if (drawable instanceof HTMLCanvasElement) {
        releaseKunCanvas(drawable)
      }
    }
  }, [drawable])

  const handleImageSelect = async (dataUrl: string) => {
    const id = ++latestIdRef.current
    setIsLoadingSource(true)
    try {
      const next = await loadEditSource(dataUrl, id)
      // 解码期间又选了别的图, 以后选的为准
      if (id !== latestIdRef.current) {
        return
      }
      setSource(next)
      onOpenCropper()
    } catch (error) {
      if (id === latestIdRef.current) {
        toast.error(error instanceof Error ? error.message : '图片加载失败')
      }
    } finally {
      if (id === latestIdRef.current) {
        setIsLoadingSource(false)
      }
    }
  }

  // 打码只是换源的子步骤: 换掉画面, id 不变, 不通知调用方
  const handleMosaicApply = (next: KunEditSource) => {
    setSource((prev) => (prev && prev.id === next.id ? next : prev))
  }

  const triggerSelect = (dataUrl: string) => {
    void handleImageSelect(dataUrl)
  }

  return (
    <div className="w-full space-y-4">
      {children ? (
        children({ onImageSelect: triggerSelect, isLoadingSource })
      ) : (
        <>
          <KunImageUploader
            onImageSelect={triggerSelect}
            isLoading={isLoadingSource}
          />

          {previewUrl && (
            <div className="relative aspect-video w-full max-w-md overflow-hidden rounded-xl border border-default-200 bg-default-100">
              <KunImage
                src={previewUrl}
                alt="Cropped image"
                className="object-contain size-full"
              />

              <KunButton
                color="danger"
                variant="solid"
                size="sm"
                className="absolute z-10 right-2 top-2"
                onPress={onRemove}
              >
                移除
              </KunButton>
            </div>
          )}
        </>
      )}

      {source && (
        <>
          <KunImageCropperModal
            key={source.id}
            isOpen={isOpenCropper}
            source={source}
            initialAspect={aspect}
            description={description}
            onComplete={onComplete}
            onOpenMosaic={onOpenMosaic}
            onClose={onCloseCropper}
          />

          <KunImageMosaicModal
            isOpen={isOpenMosaic}
            source={source}
            onApply={handleMosaicApply}
            onClose={onCloseMosaic}
          />
        </>
      )}
    </div>
  )
}
