import { describe, expect, it } from 'vitest'
import { resolveV2, v2Class, v2Slots } from '../engine'
import type { V2BaseDef, V2Def, V2SlotDef } from '../engine'
import { v2ModalRac } from '../modal.gen'
import { v2SpacerRac } from '../spacer.gen'
import { v2UserRac } from '../user.gen'

// v2 的刻度名拼出来写 (v2`text-|small` 即 text-small): 测试文件在 Tailwind 的源码扫描范围里, 字面量会让
// 站点的 CSS 多出这些名字的规则 (见 engine.ts 文件头)
const v2 = (strings: TemplateStringsArray) =>
  strings.raw.join('').replaceAll('|', '')
import { v2TwMerge } from '../merge'

// engine.ts 照搬的 tailwind-variants 1.0.0 语义与怪癖 (见文件头)。这里用手写的小表钉住, 不依赖
// @heroui/theme, 主题包删掉之后仍然有效; 与主题包逐字相同的回放核对在 tables.test.ts (过渡期)。
// 合并函数传原样拼接, 看得到拼接顺序; 只有专门测合并的用例传 v2TwMerge

const joinOnly = (classes: string) => classes

describe('resolveV2: 无槽位的表', () => {
  const def: V2Def = {
    base: 'b',
    variants: {
      size: { sm: 's-sm', md: 's-md' },
      color: { red: 'c-red', blue: 'c-blue' }
    },
    compoundVariants: [{ size: 'md', color: 'red', class: 'cv' }],
    defaultVariants: { size: 'md' }
  }

  it('顺序: base、各变体 (按声明顺序)、compoundVariants; 没传的取 defaultVariants', () => {
    expect(resolveV2(def, { color: 'red' }, joinOnly)).toBe('b s-md c-red cv')
    expect(resolveV2(def, {}, joinOnly)).toBe('b s-md')
    expect(resolveV2(def, { size: 'sm', color: 'red' }, joinOnly)).toBe(
      'b s-sm c-red'
    )
  })

  it('属性为 null: 这个变体不出类, 也不回落到默认值', () => {
    expect(resolveV2(def, { size: null, color: 'blue' }, joinOnly)).toBe(
      'b c-blue'
    )
  })

  it('什么都不出时是空串', () => {
    expect(resolveV2({ variants: {} }, {}, joinOnly)).toBe('')
  })
})

describe('resolveV2: 变体取值', () => {
  it('布尔值转成字符串键; 没传且没有默认值时落到 false 键', () => {
    const def: V2Def = {
      base: '',
      variants: { isOn: { true: 'on', false: 'off' } }
    }
    expect(resolveV2(def, {}, joinOnly)).toBe('off')
    expect(resolveV2(def, { isOn: false }, joinOnly)).toBe('off')
    expect(resolveV2(def, { isOn: true }, joinOnly)).toBe('on')
  })

  it('只写了 true 键的布尔变体: 没传即不出类', () => {
    const def: V2Def = { base: 'b', variants: { isX: { true: 'x' } } }
    expect(resolveV2(def, {}, joinOnly)).toBe('b')
    expect(resolveV2(def, { isX: false }, joinOnly)).toBe('b')
  })

  it('0 转成字符串 0 键', () => {
    const def: V2Def = { base: '', variants: { n: { 0: 'zero', 1: 'one' } } }
    expect(resolveV2(def, { n: 0 }, joinOnly)).toBe('zero')
  })
})

describe('resolveV2: 槽位模式的怪癖', () => {
  const def: V2Def = {
    slots: { base: 'B', label: 'L', empty: null },
    variants: {
      a: { x: 'ax' },
      b: { y: ['by'] },
      c: { z: { label: 'cz' } }
    },
    compoundVariants: [
      { a: 'x', class: 'cv-string' },
      { a: 'x', class: ['cv-array'] },
      { a: 'x', class: { label: 'cv-label' } }
    ]
  }

  it('变体值是裸字符串只进 base 槽, 是裸数组整个丢掉; compound 的 class 同理', () => {
    expect(resolveV2(def, { a: 'x', b: 'y', c: 'z' }, joinOnly)).toEqual({
      base: 'B ax cv-string',
      label: 'L cz cv-label',
      empty: ''
    })
  })

  it('槽位自己没有类 (冻结成 null) 时这个槽仍然出现, 值为空串', () => {
    expect(resolveV2(def, {}, joinOnly)).toEqual({
      base: 'B',
      label: 'L',
      empty: ''
    })
  })
})

describe('resolveV2: compoundVariants 与 compoundSlots 的条件', () => {
  const def: V2Def = {
    slots: { base: 'B', label: 'L' },
    variants: {
      size: { sm: '', md: '' },
      isX: { true: '' }
    },
    compoundVariants: [
      { isX: false, class: { base: 'cv-not-x' } },
      { size: ['sm', 'md'], class: { base: 'cv-sized' } }
    ],
    compoundSlots: [
      { slots: ['label'], isX: false, class: 'cs-not-x' },
      { slots: ['base', 'label'], size: ['sm'], class: 'cs-sm' }
    ]
  }

  it('compoundVariants: null / undefined / false 互相视为相等; 数组条件取值在其中即命中', () => {
    expect(resolveV2(def, {}, joinOnly)).toEqual({
      base: 'B cv-not-x',
      label: 'L'
    })
    expect(resolveV2(def, { isX: null }, joinOnly)).toEqual({
      base: 'B cv-not-x',
      label: 'L'
    })
    expect(resolveV2(def, { isX: true, size: 'md' }, joinOnly)).toEqual({
      base: 'B cv-sized',
      label: 'L'
    })
  })

  it('compoundSlots: 不做空值等价, 实际值为 undefined 即不命中; 命中时加到列出的槽位', () => {
    expect(resolveV2(def, { isX: true }, joinOnly)).toEqual({
      base: 'B',
      label: 'L'
    })
    expect(resolveV2(def, { isX: false }, joinOnly)).toEqual({
      base: 'B cv-not-x',
      label: 'L cs-not-x'
    })
    expect(resolveV2(def, { isX: true, size: 'sm' }, joinOnly)).toEqual({
      base: 'B cv-sized cs-sm',
      label: 'L cs-sm'
    })
    // 默认值算「给了值」
    expect(
      resolveV2({ ...def, defaultVariants: { isX: false } }, {}, joinOnly)
    ).toEqual({ base: 'B cv-not-x', label: 'L cs-not-x' })
  })
})

describe('resolveV2 + v2TwMerge', () => {
  it('合并用 v2 的配置: 字号与颜色不互删, 同组的后者胜出', () => {
    const def: V2Def = {
      base: v2`text-|small text-danger rounded-|small`,
      variants: { size: { lg: v2`text-|large rounded-|large` } }
    }
    expect(resolveV2(def, { size: 'lg' }, v2TwMerge)).toBe(
      v2`text-danger text-|large rounded-|large`
    )
  })
})

describe('v2Class / v2Slots 的缓存', () => {
  const def: V2BaseDef = {
    base: 'b',
    variants: { isX: { true: 'x' } },
    compoundVariants: [
      { isX: true, class: 'cv-x' },
      { isRounded: true, class: 'cv-rounded' }
    ]
  }

  it("缓存键区分 true 与 'true' (条件里两者不相等)", () => {
    expect(v2Class(def, { isX: true })).toBe('b x cv-x')
    expect(v2Class(def, { isX: 'true' })).toBe('b x')
  })

  it('只有变体与条件里出现的属性进缓存键; 同一组属性拿到同一个结果', () => {
    const first = v2Class(def, { isX: true })
    expect(v2Class(def, { isX: true, onPress: () => undefined })).toBe(first)
    // 表外的条件属性 (如 button 的 isRounded) 也进缓存键
    expect(v2Class(def, { isRounded: true })).toBe('b cv-rounded')
    expect(v2Class(def, {})).toBe('b')
  })

  it('有槽位的表返回同一个对象', () => {
    const slotted: V2SlotDef<'base'> = { slots: { base: 'B' }, variants: {} }
    expect(v2Slots(slotted, {})).toBe(v2Slots(slotted, {}))
    expect(v2Slots(slotted, {})).toEqual({ base: 'B' })
  })
})

// 类型层面的约束由 tsc 核对 (@ts-expect-error 没有报错时 tsc 失败); 运行期只确认调用本身不抛错
describe('生成的表带槽位名与变体属性的类型', () => {
  it('槽位名、属性键与取值拼错都编译不过', () => {
    const slots = v2Slots(v2ModalRac, { size: 'lg', backdrop: 'opaque' })
    expect(typeof slots.closeButton).toBe('string')
    // @ts-expect-error 拼错的槽位名
    expect(slots.closeButon).toBeUndefined()
    // @ts-expect-error 拼错的属性键
    v2Slots(v2ModalRac, { sise: 'lg' })
    // @ts-expect-error 取值不在表里
    v2Slots(v2ModalRac, { size: 'huge' })
    // @ts-expect-error 有槽位的表不能当无槽位的用
    v2Class(v2ModalRac, {})
    // @ts-expect-error 无槽位的表不能当有槽位的用
    v2Slots(v2SpacerRac, {})
    expect(v2Class(v2SpacerRac, { isInline: true })).toBeTypeOf('string')
    // 没有变体的表只收空属性
    expect(v2Slots(v2UserRac, {}).name).toBeTypeOf('string')
    // @ts-expect-error 没有变体的表不收属性
    v2Slots(v2UserRac, { isInline: true })
  })

  it('不带类型参数的 V2Def 照样能交给解析核心', () => {
    const tables: V2Def[] = [v2ModalRac, v2SpacerRac, v2UserRac]
    expect(tables).toHaveLength(3)
  })
})
