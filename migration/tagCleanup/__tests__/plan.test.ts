import { describe, expect, it } from 'vitest'
import { planTagCleanup } from '~/migration/tagCleanup/plan'
import type { TagRow } from '~/migration/tagCleanup/plan'

const tag = (id: number, name: string, games: number): TagRow => ({
  id,
  name,
  games,
  blockers: 0
})
const DIRTY: ReadonlySet<string> = new Set(['PC', '汉化'])

describe('planTagCleanup', () => {
  it('黑名单标签按作品数排; 已经没有作品的不再列出, 重跑时清单为空', () => {
    const plan = planTagCleanup(
      [tag(1, '汉化', 2), tag(2, 'PC', 5), tag(3, '纯爱', 9)],
      DIRTY
    )
    expect(plan.dirty.map(({ name }) => name)).toEqual(['PC', '汉化'])
    expect(plan.merges).toEqual([])
    expect(planTagCleanup([tag(2, 'PC', 0)], DIRTY).dirty).toEqual([])
  })

  it('只差大小写或全半角的并到作品数多的一条, 相同时留 id 小的', () => {
    const { merges } = planTagCleanup(
      [
        tag(1, '多p', 88),
        tag(2, '多P', 23),
        tag(3, '性转换（TS）', 11),
        tag(4, '性转换(TS)', 64),
        tag(6, 'rogue', 1),
        tag(5, 'Rogue', 1)
      ],
      DIRTY
    )
    expect(
      merges.map(({ keep, drop }) => [keep.id, drop.map(({ id }) => id)])
    ).toEqual([
      [1, [2]],
      [4, [3]],
      [5, [6]]
    ])
  })

  it('三种写法并成一条', () => {
    const { merges } = planTagCleanup(
      [tag(1, 'A＋1', 1), tag(2, 'A+1', 3), tag(3, 'a+1', 2)],
      DIRTY
    )
    expect(merges).toHaveLength(1)
    expect(merges[0].keep.id).toBe(2)
    expect(merges[0].drop.map(({ id }) => id)).toEqual([3, 1])
  })

  it('含义不同的同形词与黑名单的近似写法只列出来, 不处理', () => {
    const plan = planTagCleanup(
      [tag(1, 'Fog', 3), tag(2, 'FOG', 1), tag(3, 'pc', 4), tag(4, 'ＰＣ', 1)],
      DIRTY
    )
    expect(plan.dirty).toEqual([])
    expect(plan.merges).toEqual([])
    expect(plan.separate.map(({ key }) => key)).toEqual(['fog'])
    expect(plan.nearDirty.map(({ name }) => name)).toEqual(['pc', 'ＰＣ'])
  })
})
