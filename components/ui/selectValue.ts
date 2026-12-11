// KunSelect / KunMultiSelect 的取值规则。下拉报上来的是 React key (字符串) 的集合, 这里拿它回选项表
// 查: 调用方拿到的永远是表里某一项的 value 本身, 不经字符串解码。单选可能报空
// (HeroUI 的单选再点一次已选项、列表里按 Esc 都清空; 现在的列表不清空, 但隐藏的原生 select 被填成
// 空项时 react-stately 照样报空); 调用点各自写 Number(e.target.value) 或
// `as X | undefined` 时, 空串就成了一个合法的业务值 (后台用户编辑的状态下拉: Number('') 是 0,
// 即「正常」, 保存就把封禁的用户解封了, P23-01)。查不到表里的项就不回调, 这一类不必再逐处设防

export interface KunSelectOption<V extends string | number> {
  value: V
  label: string
  // 第二行的说明; 写了它, 这一项在列表里是两行
  description?: string
  // 触发器上显示的文字与键入查找用的文字, 缺省取 label
  textValue?: string
  isDisabled?: boolean
  className?: string
}

// Select.tsx 把 react-stately 的 onChange 给的值包成键的数组交进来; 'all' (全选的形状) 现在交不进来,
// 收下它时按表里的全部键算。键一律按 String 比较
export type KunSelectionKeys = 'all' | Iterable<unknown>

export const kunSelectKey = (value: string | number) => String(value)

const optionsByKey = <V extends string | number>(
  options: readonly KunSelectOption<V>[]
) => new Map(options.map((option) => [kunSelectKey(option.value), option]))

// 'all' 按表里的全部键算
const requestedKeys = <V extends string | number>(
  keys: KunSelectionKeys,
  byKey: Map<string, KunSelectOption<V>>
) => (keys === 'all' ? [...byKey.keys()] : [...keys].map(String))

// 返回 undefined 即「不回调」: 不是恰好一个键 (空集、多于一个)、表里没有的键、禁用的项、与当前值相同
export const kunResolveSingleSelection = <V extends string | number>(
  keys: KunSelectionKeys,
  options: readonly KunSelectOption<V>[],
  current: V | null
): V | undefined => {
  const byKey = optionsByKey(options)
  const selected = requestedKeys(keys, byKey)
  const option = selected.length === 1 ? byKey.get(selected[0]) : undefined
  if (!option || option.isDisabled || option.value === current) {
    return undefined
  }
  return option.value
}

// 一个值在不在集合里, 只有它是表里未禁用的项时才由这次选择决定; 禁用的项与表里没有的值
// (权限收窄后选项表里不再列出的存量值) 维持原样, 不因为动了别的项就被悄悄加上或带走。
// 顺序: 留下来的按原顺序, 新选的按选择的先后接在后面 (与直接展开 Set 的结果相同)。
// 返回 undefined 即「不回调」: 结果与当前值相同, 或不许为空时结果为空
export const kunResolveMultiSelection = <V extends string | number>(
  keys: KunSelectionKeys,
  options: readonly KunSelectOption<V>[],
  current: readonly V[],
  allowEmpty: boolean
): V[] | undefined => {
  const byKey = optionsByKey(options)
  const requested = new Set(requestedKeys(keys, byKey))
  const isSelectable = (key: string) => {
    const option = byKey.get(key)
    return option !== undefined && !option.isDisabled
  }

  const kept = current.filter((value) => {
    const key = kunSelectKey(value)
    return !isSelectable(key) || requested.has(key)
  })
  const currentKeys = new Set(current.map(kunSelectKey))
  const added = [...requested]
    .filter((key) => !currentKeys.has(key) && isSelectable(key))
    .map((key) => byKey.get(key)!.value)
  const next = [...kept, ...added]

  if (!allowEmpty && next.length === 0) {
    return undefined
  }
  const unchanged =
    next.length === current.length &&
    next.every((value, index) => value === current[index])
  return unchanged ? undefined : next
}
