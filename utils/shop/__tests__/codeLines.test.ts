import { describe, expect, it } from 'vitest'
import { SHOP_LIMITS } from '~/constants/shop'
import { parseShopCodeLines } from '~/utils/shop/codeLines'

describe('parseShopCodeLines', () => {
  it('一行一个, 去首尾空白、丢空行, CRLF 与 LF 混用都认', () => {
    expect(
      parseShopCodeLines('  AAA-1 \r\n\r\n\tBBB-2\n   \nCCC-3\r\n')
    ).toEqual({ ok: true, codes: ['AAA-1', 'BBB-2', 'CCC-3'], submitted: 3 })
  })

  it('去重并按码元升序 (两次有交集的导入以同样的顺序碰唯一索引)', () => {
    expect(parseShopCodeLines('b\na\nB\nb\n_\n0')).toEqual({
      ok: true,
      codes: ['0', 'B', '_', 'a', 'b'],
      submitted: 6
    })
  })

  it('submitted 数的是去重之前的非空行', () => {
    const result = parseShopCodeLines('X\nX\n\nX\nY')
    expect(result).toEqual({ ok: true, codes: ['X', 'Y'], submitted: 4 })
  })

  it('可见 ASCII 的符号都收', () => {
    expect(parseShopCodeLines('!#$%&*+-./:;<=>?@[]^_`{|}~')).toMatchObject({
      ok: true,
      codes: ['!#$%&*+-./:;<=>?@[]^_`{|}~']
    })
  })

  describe('不合格的行报 1 起的行号 (空行也计入行号)', () => {
    it.each([
      { name: '全角字符', text: 'OK1\n\nＡＢＣ', line: 3 },
      { name: '中文', text: '兑换码', line: 1 },
      { name: '中间有空格', text: 'OK1\nAB CD', line: 2 },
      { name: '中间有制表符', text: 'AB\tCD', line: 1 },
      {
        name: '超长',
        text: `OK1\r\nOK2\r\n${'A'.repeat(SHOP_LIMITS.codeMax + 1)}`,
        line: 3
      }
    ])('$name → 第 $line 行', ({ text, line }) => {
      const result = parseShopCodeLines(text)
      expect(result.ok).toBe(false)
      expect(result).toMatchObject({
        message: expect.stringMatching(new RegExp(`^第 ${line} 行: `))
      })
    })

    it('恰好 codeMax 个字符的码收下', () => {
      const code = 'A'.repeat(SHOP_LIMITS.codeMax)
      expect(parseShopCodeLines(code)).toEqual({
        ok: true,
        codes: [code],
        submitted: 1
      })
    })
  })

  it(`恰好 ${SHOP_LIMITS.importLinesMax} 个非空行收下, 多一行就整批拒绝`, () => {
    const lines = Array.from(
      { length: SHOP_LIMITS.importLinesMax },
      (_, i) => `CODE-${i}`
    )
    expect(parseShopCodeLines(lines.join('\n'))).toMatchObject({
      ok: true,
      submitted: SHOP_LIMITS.importLinesMax
    })
    // 空行不计数
    expect(parseShopCodeLines(['', ...lines, '', ''].join('\n'))).toMatchObject(
      { ok: true, submitted: SHOP_LIMITS.importLinesMax }
    )
    expect(parseShopCodeLines([...lines, 'ONE-MORE'].join('\n'))).toEqual({
      ok: false,
      message: `一次最多导入 ${SHOP_LIMITS.importLinesMax} 个兑换码`
    })
  })

  it('重复的行也计入上限 (submitted 数的是去重之前的)', () => {
    const lines = Array.from(
      { length: SHOP_LIMITS.importLinesMax + 1 },
      () => 'SAME'
    )
    expect(parseShopCodeLines(lines.join('\n')).ok).toBe(false)
  })

  it.each(['', '\n', '  \r\n\t\n  '])('没有非空行 (%j) → 拒绝', (text) => {
    expect(parseShopCodeLines(text)).toEqual({
      ok: false,
      message: '没有可导入的兑换码'
    })
  })
})
