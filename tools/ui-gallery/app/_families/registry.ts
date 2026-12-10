import {
  AvatarFamily,
  DividerFamily,
  LinkFamily,
  ProgressFamily,
  SkeletonFamily,
  SpinnerFamily
} from './basic'
import { ButtonFamily } from './button'
import { CardFamily } from './card'
import { CheckboxFamily } from './checkbox'
import { ChipFamily } from './chip'
import { InputFamily, TextareaFamily } from './field'
import { ModalFamily } from './modal'
import { RadioFamily } from './radio'
import { SelectFamily } from './select'
import { SliderFamily } from './slider'
import { SwitchFamily } from './switch'
import { TooltipFamily } from './tooltip'
import type { ComponentType } from 'react'

// 地址 /<family> → 这一族的页面。caseId 只有逐个地址打开一种情形的族 (modal) 用
export const GALLERY_FAMILIES: Record<
  string,
  ComponentType<{ caseId: string | null }>
> = {
  button: ButtonFamily,
  chip: ChipFamily,
  card: CardFamily,
  input: InputFamily,
  textarea: TextareaFamily,
  select: SelectFamily,
  tooltip: TooltipFamily,
  skeleton: SkeletonFamily,
  spinner: SpinnerFamily,
  progress: ProgressFamily,
  divider: DividerFamily,
  avatar: AvatarFamily,
  link: LinkFamily,
  switch: SwitchFamily,
  checkbox: CheckboxFamily,
  radio: RadioFamily,
  slider: SliderFamily,
  modal: ModalFamily
}

// 逐格截的族 (目录页的 data-kind="cells"); modal 一个地址一种, 截视口
export const GALLERY_CELL_FAMILIES = Object.keys(GALLERY_FAMILIES).filter(
  (family) => family !== 'modal'
)
