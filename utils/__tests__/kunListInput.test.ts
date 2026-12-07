import { describe, expect, it } from 'vitest'
import { addKunListItem } from '../kunListInput'
import { aliasKey } from '../term/normalize'

describe('addKunListItem', () => {
  it('默认只去首尾空白, 加在末尾, 不改原数组', () => {
    const values = ['a']
    const result = addKunListItem(values, '  Fate/stay night  ')

    expect(result).toEqual({ ok: true, next: ['a', 'Fate/stay night'] })
    expect(values).toEqual(['a'])
  })

  it('规范化后为空: 不加', () => {
    expect(addKunListItem(['a'], '')).toEqual({ ok: false, reason: 'empty' })
    expect(addKunListItem(['a'], '   ')).toEqual({
      ok: false,
      reason: 'empty'
    })
  })

  it('与已有项相同: 不加, 由调用方保留输入并提示', () => {
    expect(addKunListItem(['a', 'b'], ' b ')).toEqual({
      ok: false,
      reason: 'duplicate'
    })
  })

  it('判重按规范化之后的值: 游戏别名区分大小写, 标签 / 会社别名不区分', () => {
    expect(addKunListItem(['key'], 'KEY')).toEqual({
      ok: true,
      next: ['key', 'KEY']
    })
    expect(addKunListItem(['key'], ' KEY ', aliasKey)).toEqual({
      ok: false,
      reason: 'duplicate'
    })
    expect(addKunListItem([], ' Key ', aliasKey)).toEqual({
      ok: true,
      next: ['key']
    })
  })
})
