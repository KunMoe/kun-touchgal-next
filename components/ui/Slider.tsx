'use client'

import { useRef } from 'react'
import {
  mergeProps,
  useFocusRing,
  useNumberFormatter,
  useSlider,
  useSliderThumb,
  VisuallyHidden
} from 'react-aria'
import { useSliderState } from 'react-stately'
import { cn } from '~/utils/cn'
import { v2Slots } from './v2/engine'
import { v2Slider } from './v2/slider.gen'

// 单滑块的滑动条。行为取 react-aria 的 useSlider / useSliderThumb / useFocusRing (v2 的 use-slider.ts
// 由同样的 hook 组成), 外观取冻结的 v2 slider 表 (状态属性由这里照 v2 的写法自己写)。不用
// react-aria-components 的 Slider: 填充条的位置与轨道两端的 data-fill-start / data-fill-end 都要从
// state 算, 与 v2 一样直接用 hook 最短。
// DOM 与 v2 逐个对应 (含 v2 写的 data-slot): div(base) > div(labelWrapper) > label + output, 之后是
// div(track-wrapper) > div(track) > div(filler) + div(thumb) > VisuallyHidden > input[type=range]。
// 调用点都是单滑块、受控、横向、不带提示气泡与刻度, 只实现这些

const dataAttr = (value: boolean) => (value ? 'true' : undefined)

export interface SliderProps {
  label: string
  value: number
  onChange: (value: number) => void
  minValue: number
  maxValue: number
  step: number
  size?: 'sm' | 'md'
  isDisabled?: boolean
  className?: string
  // 右上角显示的值; 不给就按区域格式化数值 (v2 传进来的是值的数组, 单滑块时模板字符串结果相同)
  getValue?: (value: number) => string
}

export const Slider = ({
  label,
  value,
  onChange,
  minValue,
  maxValue,
  step,
  size,
  isDisabled = false,
  className,
  getValue
}: SliderProps) => {
  const trackRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const numberFormatter = useNumberFormatter()
  // 越界的受控值由 state 按步长吸附并夹进范围 (v2 自己再夹一次, 结果相同)
  const ariaProps = {
    label,
    value,
    onChange,
    minValue,
    maxValue,
    step,
    isDisabled
  }
  const state = useSliderState({ ...ariaProps, numberFormatter })
  const { groupProps, trackProps, labelProps, outputProps } = useSlider(
    ariaProps,
    state,
    trackRef
  )
  const { thumbProps, inputProps, isDragging, isFocused } = useSliderThumb(
    { index: 0, trackRef, inputRef },
    state
  )
  const { focusProps, isFocusVisible } = useFocusRing()
  // disableAnimation / isVertical 在表里没有默认值, v2 运行时总传 false
  const slots = v2Slots(v2Slider, {
    size,
    isDisabled,
    disableAnimation: false,
    isVertical: false
  })
  const fillWidth = state.getThumbPercent(0) * 100

  return (
    <div
      {...groupProps}
      className={cn(slots.base, className)}
      data-orientation="horizontal"
      data-slot="base"
    >
      <div className={slots.labelWrapper} data-slot="labelWrapper">
        <label {...labelProps} className={slots.label} data-slot="label">
          {label}
        </label>
        <output {...outputProps} className={slots.value} data-slot="value">
          {getValue
            ? getValue(state.values[0])
            : numberFormatter.format(state.values[0])}
        </output>
      </div>
      <div className={slots.trackWrapper} data-slot="track-wrapper">
        <div
          {...trackProps}
          ref={trackRef}
          className={slots.track}
          data-slot="track"
          data-fill-start={fillWidth > 0}
          data-fill-end={fillWidth === 100}
        >
          <div
            className={slots.filler}
            data-slot="filler"
            // 站点语言固定为 zh-CN (从左到右), 填充条只从左端算起
            style={{ left: '0%', width: `${fillWidth}%` }}
          />
          <div
            {...thumbProps}
            className={slots.thumb}
            data-slot="thumb"
            data-dragging={dataAttr(isDragging)}
            data-focused={dataAttr(isFocused)}
            data-focus-visible={dataAttr(isFocusVisible)}
          >
            <VisuallyHidden>
              <input {...mergeProps(inputProps, focusProps)} ref={inputRef} />
            </VisuallyHidden>
          </div>
        </div>
      </div>
    </div>
  )
}
