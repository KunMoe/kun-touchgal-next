import { describe, expect, it } from 'vitest'
import { RESOURCE_DAILY_UPLOAD_LIMIT_MB } from '~/constants/resource'
import { getKunQuotaRemaining, toKunDailyUploadQuota } from '~/utils/dailyQuota'

describe('每日额度值对象', () => {
  it('上传额度: 已用量与常量里的上限成对', () => {
    expect(toKunDailyUploadQuota(12.345)).toEqual({
      used: 12.345,
      limit: RESOURCE_DAILY_UPLOAD_LIMIT_MB
    })
  })

  it('剩余量 = 上限 - 已用量', () => {
    expect(getKunQuotaRemaining({ used: 120, limit: 5120 })).toBe(5000)
    expect(getKunQuotaRemaining({ used: 0, limit: 5120 })).toBe(5120)
    expect(getKunQuotaRemaining({ used: 5120, limit: 5120 })).toBe(0)
  })

  it('已用量超过上限时剩余量是 0, 不出负数', () => {
    expect(getKunQuotaRemaining({ used: 5121, limit: 5120 })).toBe(0)
  })
})
