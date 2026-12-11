import { describe, expect, it } from 'vitest'
import {
  kunResolveMultiSelection,
  kunResolveSingleSelection
} from '../selectValue'
import type { KunSelectOption } from '../selectValue'

const status: KunSelectOption<number>[] = [
  { value: 0, label: '正常' },
  { value: 1, label: '禁言', isDisabled: true },
  { value: 2, label: '封禁' }
]

const storage: KunSelectOption<'s3' | 'user' | 'legacy'>[] = [
  { value: 's3', label: '对象存储' },
  { value: 'user', label: '自定义链接' },
  { value: 'legacy', label: '旧存储', isDisabled: true }
]

describe('kunResolveSingleSelection', () => {
  it('选中表里另一项: 返回那一项的 value 本身 (数字仍是数字)', () => {
    expect(kunResolveSingleSelection(new Set(['0']), status, 2)).toBe(0)
    expect(kunResolveSingleSelection(new Set(['user']), storage, 's3')).toBe(
      'user'
    )
  })

  // P23-01: 再点一次已选项, HeroUI 报上来的是空集 (列表里的 Esc 原来也是; 现在的列表不清空, 隐藏的原生 select 仍可能报空)。Number('') 是 0 (正常)
  it('空集不回调, 不会被解成 0 或空串', () => {
    expect(kunResolveSingleSelection(new Set(), status, 2)).toBeUndefined()
    expect(kunResolveSingleSelection([], storage, 's3')).toBeUndefined()
  })

  it('与当前值相同不回调', () => {
    expect(kunResolveSingleSelection(new Set(['2']), status, 2)).toBeUndefined()
  })

  it('表里没有的键不回调', () => {
    expect(kunResolveSingleSelection(new Set(['9']), status, 2)).toBeUndefined()
    expect(
      kunResolveSingleSelection(new Set(['']), storage, 's3')
    ).toBeUndefined()
    // 逗号拼出来的串 (HeroUI 的 onChange 给的 target.value) 不是任何一项的键
    expect(
      kunResolveSingleSelection(new Set(['0,2']), status, null)
    ).toBeUndefined()
  })

  // 列表与键入查找都跳过禁用键, 但隐藏的原生 select 与多选的全选展开不经这层过滤
  it('禁用的项不回调', () => {
    expect(kunResolveSingleSelection(new Set(['1']), status, 2)).toBeUndefined()
  })

  it('多于一个键不回调, 不论哪个在前', () => {
    expect(
      kunResolveSingleSelection(new Set(['2', '0']), status, 2)
    ).toBeUndefined()
    expect(
      kunResolveSingleSelection(new Set(['0', '2']), status, 2)
    ).toBeUndefined()
    expect(
      kunResolveSingleSelection(new Set(['0', '2']), status, null)
    ).toBeUndefined()
  })

  // 单选模式下 HeroUI 不会报 'all'; 真报了也按表里的全部键算, 不止一项就不是「恰好一个键」
  it("'all' 按表里的全部键算", () => {
    expect(kunResolveSingleSelection('all', status, 2)).toBeUndefined()
    expect(
      kunResolveSingleSelection('all', [{ value: 7, label: '唯一' }], null)
    ).toBe(7)
  })

  it('还没有选 (null) 时选任何一项都回调, 含 value 为 0 的项', () => {
    expect(kunResolveSingleSelection(new Set(['0']), status, null)).toBe(0)
  })

  it('键按 String 比较: 数字键与字符串键都认', () => {
    expect(kunResolveSingleSelection(new Set([0]), status, 2)).toBe(0)
  })

  it('当前值不在表里时仍可改选', () => {
    expect(kunResolveSingleSelection(new Set(['2']), status, 7)).toBe(2)
  })
})

const years: KunSelectOption<string>[] = [
  { value: 'all', label: '全部年份' },
  { value: 'future', label: '未发售', isDisabled: true },
  { value: '2026', label: '2026' },
  { value: '2025', label: '2025' }
]

describe('kunResolveMultiSelection', () => {
  it('加一项: 原有的按原顺序, 新选的接在后面', () => {
    expect(
      kunResolveMultiSelection(new Set(['2025', '2026']), years, ['2025'], true)
    ).toEqual(['2025', '2026'])
    // Set 的迭代顺序是选择的先后, 不是选项表的顺序
    expect(
      kunResolveMultiSelection(
        new Set(['2025', 'all', '2026']),
        years,
        ['2025'],
        true
      )
    ).toEqual(['2025', 'all', '2026'])
  })

  it('去一项', () => {
    expect(
      kunResolveMultiSelection(new Set(['2026']), years, ['2025', '2026'], true)
    ).toEqual(['2026'])
  })

  it('清空: allowEmpty 时回调空数组, 否则不回调', () => {
    expect(kunResolveMultiSelection(new Set(), years, ['2025'], true)).toEqual(
      []
    )
    expect(
      kunResolveMultiSelection(new Set(), years, ['2025'], false)
    ).toBeUndefined()
  })

  it('结果与当前值相同不回调', () => {
    expect(
      kunResolveMultiSelection(new Set(['2025']), years, ['2025'], true)
    ).toBeUndefined()
    expect(kunResolveMultiSelection(new Set(), years, [], true)).toBeUndefined()
  })

  // Ctrl+A: react-stately 报 'all', HeroUI 把它展开成集合里的全部键 (含禁用的)
  it("'all' 与展开后的全部键: 只加上未禁用的项", () => {
    expect(kunResolveMultiSelection('all', years, ['2025'], true)).toEqual([
      '2025',
      'all',
      '2026'
    ])
    expect(
      kunResolveMultiSelection(
        new Set(['all', 'future', '2026', '2025']),
        years,
        ['2025'],
        true
      )
    ).toEqual(['2025', 'all', '2026'])
  })

  it('禁用的项维持原样: 没选的选不上, 已选的去不掉', () => {
    expect(
      kunResolveMultiSelection(new Set(['future']), years, [], true)
    ).toBeUndefined()
    expect(
      kunResolveMultiSelection(new Set(['2026']), years, ['future'], true)
    ).toEqual(['future', '2026'])
    expect(
      kunResolveMultiSelection(new Set(), years, ['future', '2026'], true)
    ).toEqual(['future'])
  })

  // 权限收窄后选项表里不再列出的存量值: 动别的项时不被带走
  it('表里没有的当前值维持原样, 表里没有的新键不加', () => {
    expect(
      kunResolveMultiSelection(
        new Set(['retired', '2026']),
        years,
        ['retired'],
        true
      )
    ).toEqual(['retired', '2026'])
    expect(
      kunResolveMultiSelection(new Set(['2026']), years, ['retired'], true)
    ).toEqual(['retired', '2026'])
    expect(
      kunResolveMultiSelection(new Set(['bogus', '2026']), years, [], true)
    ).toEqual(['2026'])
  })

  it('数字值: 回调拿到的是表里的数字', () => {
    const options: KunSelectOption<number>[] = [
      { value: 1, label: '一' },
      { value: 2, label: '二' }
    ]
    expect(
      kunResolveMultiSelection(new Set(['2', '1']), options, [2], true)
    ).toEqual([2, 1])
  })

  it('不许为空时只剩维持原样的项也算非空', () => {
    expect(
      kunResolveMultiSelection(new Set(), years, ['future', '2026'], false)
    ).toEqual(['future'])
  })
})
