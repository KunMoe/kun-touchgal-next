'use client'

import { Slider } from '~/components/ui/Slider'
import { KunButton } from '~/components/ui/Button'

interface CropControlsProps {
  scale: number
  rotate: number
  onScaleChange: (value: number) => void
  onRotateChange: (value: number) => void
  onOpenMosaic: () => void
  isDisabled?: boolean
}

export const KunCropControls = ({
  scale,
  rotate,
  onScaleChange,
  onRotateChange,
  onOpenMosaic,
  isDisabled
}: CropControlsProps) => {
  return (
    <div className="flex flex-col w-full max-w-md gap-4 p-4">
      <div className="flex flex-col gap-2">
        <label className="text-sm text-default-700">缩放比例</label>
        <Slider
          size="sm"
          step={0.1}
          maxValue={3}
          minValue={0.5}
          value={scale}
          onChange={(value) => onScaleChange(Number(value))}
          className="max-w-md"
          label="图片缩放比例"
          isDisabled={isDisabled}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm text-default-700">旋转角度</label>
        <Slider
          size="sm"
          step={1}
          maxValue={180}
          minValue={-180}
          value={rotate}
          onChange={(value) => onRotateChange(Number(value))}
          className="max-w-md"
          label="图片旋转角度"
          isDisabled={isDisabled}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm text-default-700">马赛克</label>
        <KunButton
          color="secondary"
          variant="flat"
          onPress={onOpenMosaic}
          isDisabled={isDisabled}
        >
          点击使用马赛克工具
        </KunButton>
      </div>
    </div>
  )
}
