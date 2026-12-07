import { describe, expect, it } from 'vitest'
import { getKunCountdownProgress } from '~/components/redirect/countdown'

describe('getKunCountdownProgress', () => {
  it('从 0 走到 100', () => {
    expect(getKunCountdownProgress(5, 5)).toBe(0)
    expect(getKunCountdownProgress(5, 4)).toBe(20)
    expect(getKunCountdownProgress(5, 0)).toBe(100)
  })

  // 原来的 ((delay - timeLeft) / delay) * 100 在 delay 为 0 时是 NaN
  it('延时为 0 时是满的, 不是 NaN', () => {
    expect(getKunCountdownProgress(0, 0)).toBe(100)
  })

  // 后台的延时不要求整数: 2.5 秒每秒减 1, 最后一拍 timeLeft 是 -0.5
  it('小数延时的最后一拍钳在 100', () => {
    expect(getKunCountdownProgress(2.5, 2.5)).toBe(0)
    expect(getKunCountdownProgress(2.5, 1.5)).toBe(40)
    expect(getKunCountdownProgress(2.5, -0.5)).toBe(100)
  })
})
