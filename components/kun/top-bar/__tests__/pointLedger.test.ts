import { describe, expect, it } from 'vitest'
import {
  POINT_LEDGER_PAGE_SIZE,
  formatPointDelta,
  formatPointNumber,
  pointLedgerPageCount
} from '~/components/kun/top-bar/pointLedgerFormat'

const MINUS_SIGN = '\u2212'

describe('收支明细的数值格式', () => {
  it('收入带「+」, 支出带真正的减号, 两者的色调不同', () => {
    expect(formatPointDelta(3)).toEqual({ text: '+3', tone: 'gain' })
    expect(formatPointDelta(-5)).toEqual({
      text: `${MINUS_SIGN}5`,
      tone: 'loss'
    })
    expect(formatPointDelta(-319058)).toEqual({
      text: `${MINUS_SIGN}319058`,
      tone: 'loss'
    })
  })

  it('支出不用连字符, 也不出现双重符号', () => {
    const { text } = formatPointDelta(-30)
    expect(text).not.toContain('-')
    expect(text.match(new RegExp(MINUS_SIGN, 'g'))).toHaveLength(1)
  })

  it('0 不带符号', () => {
    expect(formatPointDelta(0)).toEqual({ text: '0', tone: 'zero' })
  })

  it('余额为负时与流水用同一个减号, 非负时原样', () => {
    expect(formatPointNumber(-18)).toBe(`${MINUS_SIGN}18`)
    expect(formatPointNumber(0)).toBe('0')
    expect(formatPointNumber(120)).toBe('120')
  })
})

describe('收支明细的分页', () => {
  it('每页 20 条', () => {
    expect(POINT_LEDGER_PAGE_SIZE).toBe(20)
  })

  it('总页数向上取整, 至少 1 页', () => {
    expect(pointLedgerPageCount(0)).toBe(1)
    expect(pointLedgerPageCount(1)).toBe(1)
    expect(pointLedgerPageCount(20)).toBe(1)
    expect(pointLedgerPageCount(21)).toBe(2)
    expect(pointLedgerPageCount(41, 20)).toBe(3)
    expect(pointLedgerPageCount(50, 50)).toBe(1)
  })
})
