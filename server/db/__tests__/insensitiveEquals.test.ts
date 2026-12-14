import { describe, expect, it } from 'vitest'
import { insensitiveEquals } from '~/server/db/insensitiveEquals'

describe('insensitiveEquals', () => {
  it('转义 LIKE 通配符与反斜杠使其按字面匹配', () => {
    expect(insensitiveEquals('a_c%\\d')).toEqual({
      equals: 'a\\_c\\%\\\\d',
      mode: 'insensitive'
    })
  })

  it('转义开头下划线与结尾反斜杠, 避免通配符误报与 22025 报错', () => {
    expect(insensitiveEquals('_summer')).toEqual({
      equals: '\\_summer',
      mode: 'insensitive'
    })
    expect(insensitiveEquals('Fate\\')).toEqual({
      equals: 'Fate\\\\',
      mode: 'insensitive'
    })
    expect(insensitiveEquals('\\')).toEqual({
      equals: '\\\\',
      mode: 'insensitive'
    })
  })

  it('普通字符串原样透传', () => {
    expect(insensitiveEquals('Summer Pockets REFLECTION BLUE')).toEqual({
      equals: 'Summer Pockets REFLECTION BLUE',
      mode: 'insensitive'
    })
  })
})
