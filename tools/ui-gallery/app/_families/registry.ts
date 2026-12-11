import {
  AvatarFamily,
  DividerFamily,
  LinkFamily,
  ProgressFamily,
  SkeletonFamily,
  SpinnerFamily
} from './basic'
import { AlertFamily } from './alert'
import { AutocompleteFamily } from './autocomplete'
import { ButtonFamily } from './button'
import { CardFamily } from './card'
import { CheckboxFamily } from './checkbox'
import { ChipFamily } from './chip'
import { DrawerFamily } from './drawer'
import { DropdownFamily } from './dropdown'
import { ImageFamily } from './image'
import { InputFamily, TextareaFamily } from './field'
import { ListboxFamily } from './listbox'
import { ModalFamily } from './modal'
import { NavbarFamily, NavbarToggleFamily } from './navbar'
import { PaginationFamily } from './pagination'
import { PopoverFamily } from './popover'
import { RadioFamily } from './radio'
import { ScrollShadowFamily } from './scrollShadow'
import { SelectFamily } from './select'
import { SliderFamily } from './slider'
import { SnippetFamily } from './snippet'
import { SwitchFamily } from './switch'
import { TableFamily, TableWideFamily } from './table'
import { TabsFamily } from './tabs'
import { TooltipFamily } from './tooltip'
import { UserFamily } from './user'
import type { ComponentType } from 'react'

// 地址 /<family> → 这一族的页面。caseId 只有逐个地址打开一种情形的族 (modal、drawer、navbar) 用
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
  user: UserFamily,
  snippet: SnippetFamily,
  alert: AlertFamily,
  'scroll-shadow': ScrollShadowFamily,
  image: ImageFamily,
  'navbar-toggle': NavbarToggleFamily,
  tabs: TabsFamily,
  pagination: PaginationFamily,
  table: TableFamily,
  'table-wide': TableWideFamily,
  dropdown: DropdownFamily,
  popover: PopoverFamily,
  autocomplete: AutocompleteFamily,
  listbox: ListboxFamily,
  modal: ModalFamily,
  drawer: DrawerFamily,
  navbar: NavbarFamily
}

// 逐格截的族 (目录页的 data-kind="cells"); modal、drawer 与 navbar 一个地址一种, 截视口
const VIEWPORT_FAMILIES = ['modal', 'drawer', 'navbar']
export const GALLERY_CELL_FAMILIES = Object.keys(GALLERY_FAMILIES).filter(
  (family) => !VIEWPORT_FAMILIES.includes(family)
)
