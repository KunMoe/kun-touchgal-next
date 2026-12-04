import { describe, expect, it } from 'vitest'
import { kunUploadQuotaView } from '~/components/patch/resource/publish/uploadQuotaView'
import { toKunDailyUploadQuota } from '~/utils/dailyQuota'

describe('kunUploadQuotaView', () => {
  // 已用量曾被显示成「今日剩余上传额度」, 与服务端的判定正好相反
  it('已用是已用, 剩余是上限减已用', () => {
    expect(kunUploadQuotaView({ used: 1234.5, limit: 5120 })).toEqual({
      limit: '每日上传总额度为 5GB (5120MB)，上传越多可用额度越高。',
      usage: '今日已用 1234.500 MB，剩余 3885.500 MB',
      percent: (1234.5 / 5120) * 100
    })
  })

  it('一点没用: 剩余就是上限, 进度是 0', () => {
    const view = kunUploadQuotaView(toKunDailyUploadQuota(0))

    expect(view.usage).toBe('今日已用 0.000 MB，剩余 5120.000 MB')
    expect(view.percent).toBe(0)
  })

  it('用满: 剩余 0, 进度 100', () => {
    const view = kunUploadQuotaView(toKunDailyUploadQuota(5120))

    expect(view.usage).toBe('今日已用 5120.000 MB，剩余 0.000 MB')
    expect(view.percent).toBe(100)
  })

  it('已用超过上限: 剩余不为负, 进度不过 100', () => {
    const view = kunUploadQuotaView({ used: 6000, limit: 5120 })

    expect(view.usage).toBe('今日已用 6000.000 MB，剩余 0.000 MB')
    expect(view.percent).toBe(100)
  })

  it('上限的两种写法都从值对象来', () => {
    expect(kunUploadQuotaView({ used: 0, limit: 10240 }).limit).toBe(
      '每日上传总额度为 10GB (10240MB)，上传越多可用额度越高。'
    )
  })
})
