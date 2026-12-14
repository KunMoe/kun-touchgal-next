import { describe, expect, it } from 'vitest'
import { toKunIsoDate, toKunIsoDateOrNull } from '~/utils/isoDate'

describe('toKunIsoDate', () => {
  it('把 Date 转为带毫秒的 UTC ISO 8601 字符串', () => {
    const date = new Date('2026-11-21T08:21:27.123Z')
    expect(toKunIsoDate(date)).toBe('2026-11-21T08:21:27.123Z')
  })

  it('带时区偏移的输入也归一化到 UTC', () => {
    const date = new Date('2026-11-21T16:21:27.456+08:00')
    expect(toKunIsoDate(date)).toBe('2026-11-21T08:21:27.456Z')
  })

  it('非法 Date 抛出 RangeError', () => {
    expect(() => toKunIsoDate(new Date(Number.NaN))).toThrow(RangeError)
  })
})

describe('toKunIsoDateOrNull', () => {
  it('null 原样返回 null', () => {
    expect(toKunIsoDateOrNull(null)).toBeNull()
  })

  it('非空 Date 转为 UTC ISO 8601 字符串', () => {
    const date = new Date('2026-01-02T03:04:05.678Z')
    expect(toKunIsoDateOrNull(date)).toBe('2026-01-02T03:04:05.678Z')
  })
})
