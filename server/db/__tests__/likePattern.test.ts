import { describe, expect, it } from 'vitest'
import {
  containsPattern,
  exactPattern,
  prefixPattern
} from '~/server/db/likePattern'

describe('LIKE 模式', () => {
  it('转义 LIKE 通配符与反斜杠使其按字面匹配', () => {
    expect(exactPattern('a_c%\\d')).toBe('a\\_c\\%\\\\d')
  })

  it('转义开头下划线与结尾反斜杠, 避免通配符误报与 22025 报错', () => {
    expect(exactPattern('_summer')).toBe('\\_summer')
    expect(exactPattern('Fate\\')).toBe('Fate\\\\')
    expect(exactPattern('\\')).toBe('\\\\')
  })

  it('普通字符串原样透传', () => {
    expect(exactPattern('Summer Pockets REFLECTION BLUE')).toBe(
      'Summer Pockets REFLECTION BLUE'
    )
  })

  it('前缀与包含匹配只有自己加的 % 是通配符', () => {
    expect(prefixPattern('100%_kun\\')).toBe('100\\%\\_kun\\\\%')
    expect(containsPattern('100%_kun\\')).toBe('%100\\%\\_kun\\\\%')
  })
})
