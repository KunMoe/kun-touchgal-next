'use client'

import { Slider } from '~/components/ui/Slider'
import { BUTTON_STATES, GalleryCells } from '../_gallery/Cells'
import type { GalleryCase, GalleryGroup, GalleryState } from '../_gallery/Cells'

// 禁用的滑块进不了焦点、按不下去, 只拍悬停
const DISABLED_STATES: readonly GalleryState[] = ['hover']

// 调用点都是受控的 (value + onChange), 格子照写, 回调是空函数: 按下之后拖到格子外松开, 取值也不变。
// 悬停 / 按下对着滑块的 thumb
const noop = () => {}

const cases: GalleryCase[] = [
  {
    // components/admin/stats/KunAdminStatistic.tsx, 外面是 flex-grow max-w-xl
    id: 'md-days-get-value',
    node: (
      <div className="flex-grow max-w-xl">
        <Slider
          getValue={(value) => `${value} 天`}
          label="设置天数"
          maxValue={60}
          minValue={1}
          onChange={noop}
          step={1}
          value={1}
        />
      </div>
    )
  },
  {
    id: 'md-days-get-value-mid',
    node: (
      <div className="flex-grow max-w-xl">
        <Slider
          getValue={(value) => `${value} 天`}
          label="设置天数"
          maxValue={60}
          minValue={1}
          onChange={noop}
          step={1}
          value={30}
        />
      </div>
    )
  },
  {
    // components/kun/cropper/KunCropControls.tsx
    id: 'sm-scale',
    node: (
      <Slider
        className="max-w-md"
        label="图片缩放比例"
        maxValue={3}
        minValue={0.5}
        onChange={noop}
        size="sm"
        step={0.1}
        value={1}
      />
    )
  },
  {
    id: 'sm-scale-disabled',
    states: DISABLED_STATES,
    node: (
      <Slider
        className="max-w-md"
        isDisabled
        label="图片缩放比例"
        maxValue={3}
        minValue={0.5}
        onChange={noop}
        size="sm"
        step={0.1}
        value={1}
      />
    )
  },
  {
    id: 'sm-rotate-zero',
    node: (
      <Slider
        className="max-w-md"
        label="图片旋转角度"
        maxValue={180}
        minValue={-180}
        onChange={noop}
        size="sm"
        step={1}
        value={0}
      />
    )
  },
  {
    // components/kun/cropper/KunMosaicController.tsx
    id: 'sm-mosaic',
    node: (
      <Slider
        className="max-w-md"
        label="单位：像素"
        maxValue={48}
        minValue={16}
        onChange={noop}
        size="sm"
        step={1}
        value={24}
      />
    )
  },
  {
    // sm-scale 停在小数上: 别的格子的取值都是整数, 读不出取值文本 (aria-valuetext) 是否按语言区域格式化
    // (de-DE 下 1.5 写作 1,5)。排在最后, 前面各格的位置不动
    id: 'sm-scale-fraction',
    node: (
      <Slider
        className="max-w-md"
        label="图片缩放比例"
        maxValue={3}
        minValue={0.5}
        onChange={noop}
        size="sm"
        step={0.1}
        value={1.5}
      />
    )
  }
].map((item) => ({ width: 320, states: BUTTON_STATES, ...item }))

const GROUPS: readonly GalleryGroup[] = [
  { key: 'call-sites', title: '调用点', cases }
]

export const SliderFamily = () => (
  <GalleryCells family="slider" groups={GROUPS} />
)
