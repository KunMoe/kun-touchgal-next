'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { ReactCrop, type PercentCrop } from 'react-image-crop'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import { KunButton } from '~/components/ui/Button'
import { KunCropControls } from './KunCropControls'
import { BANNER_EDIT_LIMITS, centerAspectCrop } from './geometry'
import { renderEditResult } from './render'
import type { KunEditSource, KunImageEditResult } from './render'
import type { KunCropAspect } from './types'
import 'react-image-crop/dist/ReactCrop.css'

interface Props {
  isOpen: boolean
  source: KunEditSource
  initialAspect?: KunCropAspect
  description?: string
  onComplete: (result: KunImageEditResult) => Promise<void> | void
  onOpenMosaic: () => void
  onClose: () => void
}

// 调用方按 key={source.id} 渲染: 换图即重建组件, 选框、缩放、旋转随之复位
export const KunImageCropperModal = ({
  isOpen,
  source,
  initialAspect = { x: 16, y: 9 },
  description,
  onComplete,
  onOpenMosaic,
  onClose
}: Props) => {
  // 不限比例时 ReactCrop 不收 aspect, 选框从整张图起: 不动它就是不裁
  const aspect =
    initialAspect === 'free' ? undefined : initialAspect.x / initialAspect.y
  // 选框只有这一份百分比状态, 从 natural 初始化, 不等 <img> 的 onLoad
  const [crop, setCrop] = useState<PercentCrop>(() =>
    aspect === undefined
      ? { unit: '%', x: 0, y: 0, width: 100, height: 100 }
      : centerAspectCrop(source.natural.width, source.natural.height, aspect)
  )
  const [scale, setScale] = useState(1)
  const [rotate, setRotate] = useState(0)
  const [pending, setPending] = useState(false)

  // 在途时不让关: 关掉之后结果照样写给调用方, 取消就不再是取消。选框、缩放、旋转与打码入口
  // 也锁住: 在途期间改的不会进这次结果, 打开的打码在提交之后已经没有出口
  const handleClose = () => {
    if (!pending) {
      onClose()
    }
  }

  // 唯一的提交出口: 画出成对的结果、等调用方写完再关; 任何一步失败都留在弹窗里
  const handleCropComplete = async () => {
    setPending(true)
    try {
      const result = await renderEditResult(
        source,
        crop,
        scale,
        rotate,
        BANNER_EDIT_LIMITS
      )
      await onComplete(result)
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '图片处理失败')
    } finally {
      setPending(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="3xl"
      scrollBehavior="inside"
    >
      <ModalContent>
        <ModalHeader className="flex-col">
          <h2>裁剪图片</h2>
          <p className="font-medium text-base">{description}</p>
        </ModalHeader>
        <ModalBody>
          <div className="flex flex-col items-center gap-4">
            {/* 限高写在 ReactCrop 的根上: 包里的样式表让里面的 <img> 继承这个值 (max-height: inherit),
                它没有分层, 直接写在 <img> 上的工具类压不过它, 竖图会按整个弹窗的宽度撑开、选框的把手
                落到视口外面 */}
            <ReactCrop
              crop={crop}
              onChange={(_, percentCrop) => setCrop(percentCrop)}
              aspect={aspect}
              minHeight={100}
              disabled={pending}
              className="max-h-[60vh]"
            >
              <img
                alt="Crop me"
                src={source.url}
                style={{ transform: `scale(${scale}) rotate(${rotate}deg)` }}
                className="object-contain"
              />
            </ReactCrop>

            <KunCropControls
              scale={scale}
              rotate={rotate}
              onScaleChange={setScale}
              onRotateChange={setRotate}
              onOpenMosaic={onOpenMosaic}
              isDisabled={pending}
            />
          </div>
        </ModalBody>
        <ModalFooter>
          <KunButton
            color="danger"
            variant="light"
            onPress={handleClose}
            isDisabled={pending}
          >
            取消
          </KunButton>
          <KunButton
            color="primary"
            onPress={handleCropComplete}
            isPending={pending}
          >
            裁剪图片
          </KunButton>
        </ModalFooter>
      </ModalContent>
    </Modal>
  )
}
