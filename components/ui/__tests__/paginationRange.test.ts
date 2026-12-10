import { describe, expect, it } from 'vitest'
import { kunDotsTarget, kunPaginationRange } from '../paginationRange'

// 期望值是 v2 (@heroui/use-pagination 2.2.15) 对同一组输入排出的格子: 换掉 HeroUI 之前在
// total 0..25、siblings 0..2、带不带翻页钮的全部组合上逐一对过 v2 的渲染结果
describe('kunPaginationRange (照 v2 的 usePagination)', () => {
  it('页数不超过 2 * siblings + 5 时全部列出', () => {
    expect(kunPaginationRange({ total: 7, page: 4 })).toEqual([
      1, 2, 3, 4, 5, 6, 7
    ])
    expect(kunPaginationRange({ total: 5, page: 3, siblings: 0 })).toEqual([
      1, 2, 3, 4, 5
    ])
    expect(kunPaginationRange({ total: 1, page: 1 })).toEqual([1])
    expect(kunPaginationRange({ total: 0, page: 1 })).toEqual([])
  })

  it('靠近首页只有右侧省略号, 靠近末页只有左侧省略号, 两头的页码个数相同', () => {
    expect(kunPaginationRange({ total: 8, page: 1 })).toEqual([
      1,
      2,
      3,
      4,
      5,
      'dots',
      8
    ])
    expect(kunPaginationRange({ total: 8, page: 8 })).toEqual([
      1,
      'dots',
      4,
      5,
      6,
      7,
      8
    ])
  })

  it('当前页在中间时两侧都有省略号, 两侧各留 siblings 个相邻页', () => {
    expect(kunPaginationRange({ total: 20, page: 10 })).toEqual([
      1,
      'dots',
      9,
      10,
      11,
      'dots',
      20
    ])
    expect(kunPaginationRange({ total: 20, page: 10, siblings: 2 })).toEqual([
      1,
      'dots',
      8,
      9,
      10,
      11,
      12,
      'dots',
      20
    ])
  })

  it('省略号出现的分界: 与首末页隔开两页以上才收起', () => {
    const at = (page: number) => kunPaginationRange({ total: 10, page })
    expect(at(4)).toEqual([1, 2, 3, 4, 5, 'dots', 10])
    expect(at(5)).toEqual([1, 'dots', 4, 5, 6, 'dots', 10])
    expect(at(6)).toEqual([1, 'dots', 5, 6, 7, 'dots', 10])
    expect(at(7)).toEqual([1, 'dots', 6, 7, 8, 9, 10])
  })

  it('siblings 0 (楼中楼回复的分页): 带翻页钮也只占 7 格', () => {
    const reply = (page: number) =>
      kunPaginationRange({ total: 9, page, siblings: 0, showControls: true })
    expect(reply(1)).toEqual(['prev', 1, 2, 3, 'dots', 9, 'next'])
    expect(reply(5)).toEqual(['prev', 1, 'dots', 5, 'dots', 9, 'next'])
    expect(reply(9)).toEqual(['prev', 1, 'dots', 7, 8, 9, 'next'])
  })

  it('showControls 在两端加上翻页钮', () => {
    expect(
      kunPaginationRange({ total: 3, page: 2, showControls: true })
    ).toEqual(['prev', 1, 2, 3, 'next'])
  })
})

describe('kunDotsTarget (省略号一次跳 5 页)', () => {
  it('当前页之前的省略号往前跳, 之后的往后跳, 钳在 [1, total]', () => {
    expect(kunDotsTarget(10, 20, true)).toBe(5)
    expect(kunDotsTarget(10, 20, false)).toBe(15)
    expect(kunDotsTarget(4, 20, true)).toBe(1)
    expect(kunDotsTarget(18, 20, false)).toBe(20)
  })
})
