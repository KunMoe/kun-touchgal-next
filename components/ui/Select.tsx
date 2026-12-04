'use client'

import { Select, SelectItem } from '@heroui/select'
import {
  kunResolveMultiSelection,
  kunResolveSingleSelection,
  kunSelectKey
} from './selectValue'
import type { SelectProps } from '@heroui/select'
import type { KunSelectOption } from './selectValue'

export type { KunSelectOption } from './selectValue'

// 全站的下拉只经这两个组件: 选项是一张表, 取值按表回查 (规则与理由在
// selectValue.ts)。SelectItem 是集合标记, react-stately 直接读它的静态方法, 外面包一层组件就
// 认不出来, 所以由这里按选项表渲染, 不对外暴露 children。
// 外观属性按调用点实际用到的列名单, 不做 ...rest 透传: 透传会把 selectedKeys / onChange /
// disallowEmptySelection 一并放回来, 取值就又可以绕开选项表
type KunSelectChrome = Pick<
  SelectProps,
  | 'label'
  | 'aria-label'
  | 'placeholder'
  | 'size'
  | 'radius'
  | 'className'
  | 'classNames'
  | 'labelPlacement'
  | 'startContent'
  | 'isInvalid'
  | 'errorMessage'
  | 'isRequired'
  | 'isDisabled'
  | 'id'
>

export type KunSelectProps<V extends string | number> = KunSelectChrome & {
  options: readonly KunSelectOption<V>[]
  // null: 还没有选 (显示 placeholder)
  value: V | null
  // 只在选中了表里另一个未禁用的项时调用, 拿到的是那一项的 value
  onValueChange: (value: V) => void
}

export type KunMultiSelectProps<V extends string | number> = KunSelectChrome & {
  options: readonly KunSelectOption<V>[]
  values: readonly V[]
  // 只在结果与 values 不同时调用
  onValuesChange: (values: V[]) => void
  // false: 至少留一项, 取消最后一项不生效
  allowEmpty?: boolean
}

const renderItems = <V extends string | number>(
  options: readonly KunSelectOption<V>[]
) =>
  options.map((option) => (
    <SelectItem
      key={kunSelectKey(option.value)}
      textValue={option.textValue ?? option.label}
      className={option.className}
    >
      {option.description ? (
        <div className="flex flex-col">
          <span className="text">{option.label}</span>
          <span className="text-small text-default-500">
            {option.description}
          </span>
        </div>
      ) : (
        option.label
      )}
    </SelectItem>
  ))

// 没有禁用项时不传: 每次渲染给一个新的空数组会让 HeroUI 重建禁用键集合
const disabledKeysOf = <V extends string | number>(
  options: readonly KunSelectOption<V>[]
) => {
  const keys = options
    .filter((option) => option.isDisabled)
    .map((option) => kunSelectKey(option.value))
  return keys.length > 0 ? keys : undefined
}

export const KunSelect = <V extends string | number>({
  options,
  value,
  onValueChange,
  ...chrome
}: KunSelectProps<V>) => (
  <Select
    {...chrome}
    selectionMode="single"
    selectedKeys={value === null ? [] : [kunSelectKey(value)]}
    disabledKeys={disabledKeysOf(options)}
    onSelectionChange={(keys) => {
      const next = kunResolveSingleSelection(keys, options, value)
      if (next !== undefined) {
        onValueChange(next)
      }
    }}
  >
    {renderItems(options)}
  </Select>
)

export const KunMultiSelect = <V extends string | number>({
  options,
  values,
  onValuesChange,
  allowEmpty = true,
  ...chrome
}: KunMultiSelectProps<V>) => (
  <Select
    {...chrome}
    selectionMode="multiple"
    disallowEmptySelection={!allowEmpty}
    selectedKeys={values.map(kunSelectKey)}
    disabledKeys={disabledKeysOf(options)}
    onSelectionChange={(keys) => {
      const next = kunResolveMultiSelection(keys, options, values, allowEmpty)
      if (next !== undefined) {
        onValuesChange(next)
      }
    }}
  >
    {renderItems(options)}
  </Select>
)
