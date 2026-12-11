'use client'

import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader
} from '~/components/ui/Modal'
import toast from 'react-hot-toast'
import { FC, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { KunButton } from '~/components/ui/Button'
import {
  BANNER_EDIT_LIMITS,
  brushToBacking,
  fitWithin,
  pixelate,
  toBackingPoint
} from './geometry'
import type { KunSize } from './geometry'
import { createKunCanvas, encodePreview, releaseKunCanvas } from './render'
import type { KunEditSource } from './render'
import { KunMosaicController } from './KunMosaicController'

interface Props {
  isOpen: boolean
  source: KunEditSource
  // 「完成」只把工作画布回灌为会话的新源 (id 不变), 不向调用方提交任何东西
  onApply: (next: KunEditSource) => void
  onClose: () => void
}

export const KunImageMosaicModal: FC<Props> = ({
  isOpen,
  source,
  onApply,
  onClose
}) => {
  const [pending, setPending] = useState(false)

  const handleClose = () => {
    if (!pending) {
      onClose()
    }
  }

  // 有状态的部分在 ModalContent 里面: 弹窗 (components/ui/Modal) 关闭即卸载内容, 取消就是丢弃
  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="3xl"
      scrollBehavior="inside"
    >
      <ModalContent>
        <KunMosaicWorkspace
          source={source}
          pending={pending}
          onPendingChange={setPending}
          onApply={onApply}
          onClose={handleClose}
          onDone={onClose}
        />
      </ModalContent>
    </Modal>
  )
}

interface Stroke {
  pointerId: number
  point: [number, number]
  width: number
  pattern: CanvasPattern
}

interface WorkspaceProps {
  source: KunEditSource
  pending: boolean
  onPendingChange: (pending: boolean) => void
  onApply: (next: KunEditSource) => void
  onClose: () => void
  onDone: () => void
}

const KunMosaicWorkspace = ({
  source,
  pending,
  onPendingChange,
  onApply,
  onClose,
  onDone
}: WorkspaceProps) => {
  // 以打开时的源为底图: 回灌之后父组件传来的新源就是这张画布本身, 不能再拿它重画
  const [base] = useState(source)
  // 后备存储只取决于 natural 与预算, 与弹窗的显示宽度无关
  const [backing] = useState<KunSize>(() =>
    fitWithin(base.natural, BANNER_EDIT_LIMITS.working)
  )
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layerRef = useRef<{
    block: number
    canvas: HTMLCanvasElement
    pattern: CanvasPattern
  } | null>(null)
  const strokeRef = useRef<Stroke | null>(null)
  const appliedRef = useRef(false)
  // 底图画上了才允许「完成」: iOS 超出 canvas 内存上限时 getContext 返回 null, 画布是透明的
  const drawnRef = useRef(false)
  const [mosaicSize, setMosaicSize] = useState(24)

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    canvas.width = backing.width
    canvas.height = backing.height
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(base.drawable, 0, 0, backing.width, backing.height)
    }
    drawnRef.current = !!ctx

    return () => {
      if (layerRef.current) {
        releaseKunCanvas(layerRef.current.canvas)
        layerRef.current = null
      }
      // 回灌出去的画布归会话所有, 不能释放
      if (!appliedRef.current) {
        releaseKunCanvas(canvas)
      }
    }
  }, [base, backing])

  // 像素化层按块大小从底图生成一次, 之后每个指针事件只描当前线段, 不再整帧 putImageData。
  // pattern 随层缓存: createPattern 会复制一份层的位图, 不必每一笔都复制
  const patternFor = (block: number) => {
    if (layerRef.current?.block !== block) {
      const layer = layerRef.current?.canvas ?? createKunCanvas(backing).canvas
      const layerCtx = layer.getContext('2d')
      if (!layerCtx) {
        return null
      }
      // 复用上一个块大小的层时先清空, 否则底图的透明区域会透出旧的像素块
      layerCtx.clearRect(0, 0, backing.width, backing.height)
      layerCtx.drawImage(base.drawable, 0, 0, backing.width, backing.height)
      const imageData = layerCtx.getImageData(
        0,
        0,
        backing.width,
        backing.height
      )
      layerCtx.putImageData(
        pixelate(imageData, backing.width, backing.height, block),
        0,
        0
      )
      const pattern = layerCtx.createPattern(layer, 'no-repeat')
      if (!pattern) {
        return null
      }
      layerRef.current = { block, canvas: layer, pattern }
    }
    return layerRef.current.pattern
  }

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (pending || appliedRef.current || strokeRef.current) {
      return
    }
    // 只认主键: 鼠标右键、笔的橡皮头 (button 5) 不涂
    if (e.button !== 0) {
      return
    }
    const canvas = e.currentTarget
    const ctx = canvas.getContext('2d')
    const rect = canvas.getBoundingClientRect()
    if (!ctx || !rect.width) {
      return
    }
    // 块大小与笔宽都按 CSS 像素给出, 滑块只影响之后的笔迹
    const width = brushToBacking(mosaicSize, rect.width, backing.width)
    const pattern = patternFor(width)
    if (!pattern) {
      return
    }

    canvas.setPointerCapture(e.pointerId)
    const point = toBackingPoint(e.clientX, e.clientY, rect, backing)
    strokeRef.current = { pointerId: e.pointerId, point, width, pattern }

    ctx.fillStyle = pattern
    ctx.beginPath()
    ctx.arc(point[0], point[1], width / 2, 0, Math.PI * 2)
    ctx.fill()
  }

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const stroke = strokeRef.current
    if (!stroke || stroke.pointerId !== e.pointerId) {
      return
    }
    // 丢了 pointerup (按住时切走了窗口) 之后不按键移动, 结束这一笔
    if (e.buttons === 0) {
      strokeRef.current = null
      return
    }
    const canvas = e.currentTarget
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    const point = toBackingPoint(
      e.clientX,
      e.clientY,
      canvas.getBoundingClientRect(),
      backing
    )

    ctx.strokeStyle = stroke.pattern
    ctx.lineWidth = stroke.width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(stroke.point[0], stroke.point[1])
    ctx.lineTo(point[0], point[1])
    ctx.stroke()
    stroke.point = point
  }

  const handlePointerEnd = (e: PointerEvent<HTMLCanvasElement>) => {
    if (strokeRef.current?.pointerId === e.pointerId) {
      strokeRef.current = null
    }
  }

  // 工作画布无损回灌为新源; 另编一份有损预览只给裁剪弹窗的 <img> 显示
  const handleMosaicComplete = async () => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    if (!drawnRef.current) {
      toast.error('图片过大, 无法创建打码画布')
      return
    }
    strokeRef.current = null
    onPendingChange(true)
    try {
      const preview = await encodePreview(canvas)
      appliedRef.current = true
      onApply({
        id: base.id,
        url: URL.createObjectURL(preview),
        drawable: canvas,
        natural: backing
      })
      onDone()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '图片处理失败')
    } finally {
      onPendingChange(false)
    }
  }

  return (
    <>
      <ModalHeader className="flex-col">
        <h2>图片打码</h2>
        <p className="font-medium text-base">
          使用 光标涂抹 来为图片添加马赛克
        </p>
      </ModalHeader>
      <ModalBody>
        <div className="flex flex-col items-center gap-4">
          <canvas
            ref={canvasRef}
            width={backing.width}
            height={backing.height}
            className="max-w-full max-h-[60vh] touch-none cursor-crosshair"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onLostPointerCapture={handlePointerEnd}
          />
          <KunMosaicController
            mosaicSize={mosaicSize}
            onMosaicSizeChange={setMosaicSize}
          />
        </div>
      </ModalBody>
      <ModalFooter>
        <KunButton
          color="danger"
          variant="light"
          onPress={onClose}
          isDisabled={pending}
        >
          取消
        </KunButton>
        <KunButton
          color="primary"
          onPress={handleMosaicComplete}
          isPending={pending}
        >
          完成
        </KunButton>
      </ModalFooter>
    </>
  )
}
