import { v2TwMerge } from './merge'

// HeroUI v2 主题表的解析器。同目录的 *.gen.ts 是从 @heroui/theme 2.4.19 的 tv() 定义冻结下来的数据;
// 主题包已经删了, 这些表是 v2 类名唯一的来源, 并且只留着适配层用得到的部分 (见各表的文件头)。这里按
// tailwind-variants 1.0.0 (v2 主题包用的版本) 的语义把「表 + 变体属性」解析成类名, 适配层靠它拿到与
// v2 运行时相同的类名 (除了下面三样冻结时的改写, 逐字相同; 冻结时拿主题包自己的 tv() 输出比对过)。
// 解析语义由 __tests__/engine.test.ts 的手写小表钉住。
//
// 实现的子集 (只到这些表用得到的为止):
// - base (无槽位) 或 slots (有槽位); 变体值是字符串、数组 (可嵌套) 或「槽位 → 类名」的映射。有槽位时
//   tv 总会补一个 base 槽, 表里没写 base 类的冻结成 null, 这里照常输出空串
// - 变体取值: 属性为 null 时这个变体不出类; 否则取属性值, 没给就取 defaultVariants; 布尔值与 0 先转成
//   字符串, 结果为空时落到 'false' 键 (布尔变体只写了 true 键时, 没给即不出类)
// - compoundVariants: 条件值可为数组 (取值在其中即命中); null / undefined / false 三者互相视为相等
// - compoundSlots: 命中时把类名加到列出的槽位; 条件不做上面的 null / false 等价, 实际值为 undefined
//   即不命中 (tv 1.0.0 原样如此)
// - 每个槽位的输出是 twMerge (v2TwMerge, 配置照抄 v2 主题包, 见 merge.ts) 合并之后的结果, 顺序为: 槽位自己的类、
//   各变体 (按变体声明顺序)、compoundVariants、compoundSlots
//
// 不实现: responsiveVariants (主题包没开); extend (冻结时 tv 已把 extend 展开进表里); 槽位函数的
// 调用参数 (v2 组件写的 slots.base({ class })) 与按槽位覆盖变体值: 调用方的 className 由适配层自己
// 用 v2TwMerge 并进来。
//
// 刻意照搬的怪癖 (表是逐字冻结的, 只有照搬这些语义, 输出才与 v2 运行时相同):
// 1. 槽位模式下, 变体值是裸字符串时只进 base 槽; 是裸数组时整个丢掉 (tv 拿槽位名去索引那个数组,
//    取到 undefined)。compoundVariants 的 class 是裸数组时同样丢掉。
// 2. compoundVariants 里 null / undefined / false 互相视为相等, compoundSlots 不这样 (见上)。
// 3. tv 先把命中的 compoundVariants 按槽位各合并一次、最后整体再合并一次; 这里只在最后合并一次。
//    twMerge 对已合并过的子序列再合并结果不变 (冻结时与主题包的输出比对过, 逐字相等), 所以不照抄这次
//    多余的合并。
//
// 合并配置是 v2 的 (merge.ts), 类名由 v2 插件定义。生成器在类名上只做三件事:
// - 刻度换名 (scale.ts): 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (text-{small} →
//   text-sm、border-{medium} → border-2、shadow-{small} → shadow-(--heroui-box-shadow-small) 等), 表也
//   可能经默认配置的 tailwind-merge 合并, 自带写法在两种配置里都归到正确的组。颜色名 (bg-default 等)
//   与没有对应写法的 v2 名 (opacity-{hover}、transition-{background} 等) 不换。对照表与理由在 scale.ts
// - 口味 (flavor): 只改写交互状态的前缀。v2 口味原样 (适配层自己写 v2 的 data-hover / data-focus 等
//   属性); rac 口味把 data-[hover=true] / data-[focus=true] 换成 react-aria-components 的
//   data-[hovered=true] / data-[focused=true]; pseudo 口味给没有 JS 状态的原生元素 (链接式按钮、链接
//   卡片), 把 data-[hover=true] / data-[pressed=true] / data-[focus-visible=true] 换成 hover: /
//   active: / focus-visible:。导出名的后缀标明口味 (v2Button 无后缀 / v2ButtonRac / v2ButtonPseudo)。
// - solid 线型: 每个带前缀的 2px 轮廓宽度类后面补一个同前缀的 solid 线型类 (outline- 加 solid)。
//   Tailwind 4.3 的 outline-hidden (v2 每个可聚焦元素的基类都有) 把 --tw-outline-style 置成 none, 而
//   轮廓宽度类的线型取自这个变量: 焦点环有宽度、有颜色, 线型却是 none, 画不出来。v2 运行时靠
//   styles/index.css 里那条不在 layer 里的 [data-focus-visible='true'] 规则兜住; pseudo 口味的
//   focus-visible: 没有这个属性, 适配层也不该依赖那条全局规则, 所以在同一个状态里把线型写回表里,
//   三种口味一律补。
//
// 这个目录在 Tailwind 的源码扫描范围里: 手写的文件 (这里、scale.ts 与测试) 里写成字面量的类名会进
// 站点的 CSS。不在表里的类名在注释里写成花括号的形式 (text-{small}), 代码里拼出来写。merge.ts 的
// 配置表照抄主题包, 是唯一的例外

export type V2ClassValue =
  string | readonly V2ClassValue[] | null | undefined | false

export type V2SlotMap = Readonly<Record<string, V2ClassValue>>

export type V2Props = Readonly<Record<string, unknown>>

// 表的变体属性类型只活在类型里: 生成器给每张表注上 V2BaseDef<P> / V2SlotDef<S, P>, 对象里没有这个键,
// v2Class / v2Slots 从注解里把 P 取出来检查调用方传的属性
declare const v2PropsOf: unique symbol

interface V2DefCommon<P extends V2Props> {
  readonly variants: Readonly<
    Record<string, Readonly<Record<string, V2ClassValue | V2SlotMap>>>
  >
  // 条件键是变体名 (也可以是表外的属性名, 如 button 的 isRounded), 值为字符串、布尔或数组
  readonly compoundVariants?: readonly Readonly<Record<string, unknown>>[]
  readonly compoundSlots?: readonly Readonly<Record<string, unknown>>[]
  readonly defaultVariants?: Readonly<Record<string, unknown>>
  readonly [v2PropsOf]?: P
}

// 无槽位的表: 解析成一个类名串
export interface V2BaseDef<P extends V2Props = V2Props> extends V2DefCommon<P> {
  readonly base?: V2ClassValue
  readonly slots?: undefined
}

// 有槽位的表: 解析成「槽位 → 类名串」, 槽位名是 S (生成器写出每张表的槽位名联合)
export interface V2SlotDef<
  S extends string = string,
  P extends V2Props = V2Props
> extends V2DefCommon<P> {
  readonly base?: undefined
  readonly slots: Readonly<Record<S, V2ClassValue>>
}

// 解析核心与测试用的不带类型参数的形状
export type V2Def = V2BaseDef | V2SlotDef
export type V2Merge = (classes: string) => string
export type V2Resolved = string | Readonly<Record<string, string>>

const flatten = (value: unknown, out: string[]) => {
  if (!value) {
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      flatten(item, out)
    }
    return
  }
  if (typeof value === 'string') {
    out.push(value)
  }
}

const join = (...values: unknown[]) => {
  const out: string[] = []
  for (const value of values) {
    flatten(value, out)
  }
  return out.join(' ').replace(/\s+/g, ' ').trim()
}

const falsyToString = (value: unknown) =>
  typeof value === 'boolean' ? `${value}` : value === 0 ? '0' : value

const isNullish = (value: unknown) =>
  value === null || value === undefined || value === false

const variantValue = (def: V2Def, key: string, props: V2Props) => {
  const options = def.variants[key]
  if (!options || Object.keys(options).length === 0) {
    return undefined
  }
  const prop = props[key]
  if (prop === null) {
    return undefined
  }
  const own = falsyToString(prop)
  const picked =
    own !== null && own !== undefined && typeof own !== 'object'
      ? own
      : falsyToString(def.defaultVariants?.[key])
  return options[String(picked || 'false')]
}

// 条件求值用的属性: defaultVariants 打底, 调用方给了的 (不是 undefined) 盖上去
const conditionProps = (def: V2Def, props: V2Props) => {
  const merged: Record<string, unknown> = { ...def.defaultVariants }
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) {
      merged[key] = value
    }
  }
  return merged
}

const compoundVariantClasses = (
  def: V2Def,
  merged: Record<string, unknown>
) => {
  const hits: unknown[] = []
  for (const { class: cls, className, ...conditions } of def.compoundVariants ??
    []) {
    const match = Object.entries(conditions).every(([key, expected]) => {
      const actual = merged[key]
      if (Array.isArray(expected)) {
        return expected.includes(actual)
      }
      return (isNullish(expected) && isNullish(actual)) || actual === expected
    })
    if (match) {
      hits.push(cls, className)
    }
  }
  return hits
}

const compoundSlotClasses = (
  def: V2Def,
  merged: Record<string, unknown>,
  slot: string
) => {
  const hits: unknown[] = []
  for (const {
    slots,
    class: cls,
    className,
    ...conditions
  } of def.compoundSlots ?? []) {
    if (!Array.isArray(slots) || !slots.includes(slot)) {
      continue
    }
    const match = Object.entries(conditions).every(([key, expected]) => {
      const actual = merged[key]
      return (
        actual !== undefined &&
        (Array.isArray(expected)
          ? expected.includes(actual)
          : actual === expected)
      )
    })
    if (match) {
      hits.push(cls, className)
    }
  }
  return hits
}

const isSlotMap = (value: unknown): value is V2SlotMap =>
  !!value && typeof value === 'object' && !Array.isArray(value)

// 槽位模式下一个变体值 / compound 类落到某个槽位的部分 (怪癖 1)
const pickSlot = (value: unknown, slot: string) => {
  if (typeof value === 'string') {
    return slot === 'base' ? value : undefined
  }
  return isSlotMap(value) ? value[slot] : undefined
}

// 纯函数: 合并函数由调用方注入 (v2Class / v2Slots 传 v2TwMerge; 测试多半传原样拼接, 看拼接顺序)
export const resolveV2 = (
  def: V2Def,
  props: V2Props,
  merge: V2Merge
): V2Resolved => {
  const values = Object.keys(def.variants).map((key) =>
    variantValue(def, key, props)
  )
  const merged = conditionProps(def, props)
  const compounds = compoundVariantClasses(def, merged)

  if (!def.slots) {
    return merge(join(def.base, values, compounds))
  }

  const out: Record<string, string> = {}
  for (const [slot, own] of Object.entries(def.slots)) {
    out[slot] = merge(
      join(
        own,
        values.map((value) => pickSlot(value, slot)),
        compounds.map((value) => pickSlot(value, slot)),
        compoundSlotClasses(def, merged, slot)
      )
    )
  }
  return out
}

// 结果只取决于变体与条件里出现的属性: 缓存键只拼这些 (带上类型, true 与 'true' 在条件里不相等)
const keyNames = new WeakMap<V2Def, readonly string[]>()

const relevantKeys = (def: V2Def) => {
  let names = keyNames.get(def)
  if (!names) {
    const set = new Set(Object.keys(def.variants))
    for (const entry of [
      ...(def.compoundVariants ?? []),
      ...(def.compoundSlots ?? [])
    ]) {
      for (const key of Object.keys(entry)) {
        if (key !== 'class' && key !== 'className' && key !== 'slots') {
          set.add(key)
        }
      }
    }
    names = [...set]
    keyNames.set(def, names)
  }
  return names
}

const cache = new WeakMap<V2Def, Map<string, V2Resolved>>()

// 每张表、每组变体属性只解析一次。表的变体都是有限的枚举与布尔值, 缓存条目数有上界。
// 返回的对象是共享的, 调用方不要改它
const resolveCached = (def: V2Def, props: V2Props): V2Resolved => {
  let byKey = cache.get(def)
  if (!byKey) {
    byKey = new Map()
    cache.set(def, byKey)
  }
  const key = relevantKeys(def)
    .map((name) => {
      const value = props[name]
      return `${typeof value}:${String(value)}`
    })
    .join('|')
  let hit = byKey.get(key)
  // 解析结果可以是空串 (什么类都不出的表): 按「有没有这一项」判断, 不按真假
  if (hit === undefined) {
    hit = resolveV2(def, props, v2TwMerge)
    byKey.set(key, hit)
  }
  return hit
}

// 适配层的两个入口, 按表有没有槽位分开: 属性按表的变体检查 (键拼错、取值不在表里都编译不过),
// 有槽位的表返回的对象按槽位名联合取键, 拼错的槽位名编译不过
export const v2Class = <P extends V2Props>(
  def: V2BaseDef<P>,
  props: NoInfer<P>
): string => resolveCached(def, props) as string

export const v2Slots = <S extends string, P extends V2Props>(
  def: V2SlotDef<S, P>,
  props: NoInfer<P>
): Readonly<Record<S, string>> =>
  resolveCached(def, props) as Readonly<Record<S, string>>
