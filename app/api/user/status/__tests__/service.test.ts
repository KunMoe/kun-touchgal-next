import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RESOURCE_DAILY_UPLOAD_LIMIT_MB } from '~/constants/resource'

// getUserStatus 是 UserState 唯一的映射 (登录、注册、2FA 第二步与会话接口都取它的结果)

const { findUniqueMock } = vi.hoisted(() => ({ findUniqueMock: vi.fn() }))

vi.mock('~/prisma/index', () => ({
  prisma: { user: { findUnique: findUniqueMock } }
}))

vi.mock('~/app/api/admin/setting/redirect/getRedirectConfig', () => ({
  getRedirectConfig: vi.fn(async () => ({
    enableRedirect: true,
    excludedDomains: [],
    delaySeconds: 5
  }))
}))

// 审核关闭: 不查暂存的头像与签名
vi.mock('~/server/moderation/config', () => ({
  getModerationConfig: vi.fn(async () => ({ enabled: false }))
}))

vi.mock('~/server/moderation/taskCodec', () => ({
  decodeModerationTask: vi.fn()
}))

import { getUserStatus } from '~/app/api/user/status/service'

const row = {
  id: 7,
  name: 'kun',
  avatar: '',
  bio: '',
  moemoepoint: 30,
  role: 2,
  status: 0,
  daily_check_in: 1,
  daily_upload_size: 12.345,
  enable_email_notice: true,
  allow_private_message: true,
  blocked_tag_ids: [1]
}

beforeEach(() => {
  findUniqueMock.mockReset().mockResolvedValue(row)
})

describe('getUserStatus 的每日额度', () => {
  it('上传额度以「已用 / 上限」的值对象下发, 已用量取 daily_upload_size', async () => {
    const state = await getUserStatus(7)

    expect(state).toMatchObject({
      uid: 7,
      dailyCheckIn: 1,
      dailyUploadMb: { used: 12.345, limit: RESOURCE_DAILY_UPLOAD_LIMIT_MB }
    })
  })

  // 原来把已用量以 dailyUploadLimit / dailyImageLimit 之名下发: 前者被读成过剩余额度, 后者没有人读
  it('不再下发裸数字的旧字段, 也不再读 daily_image_count', async () => {
    const state = await getUserStatus(7)

    expect(state).not.toHaveProperty('dailyUploadLimit')
    expect(state).not.toHaveProperty('dailyImageLimit')
    const [{ select }] = findUniqueMock.mock.calls[0] as [
      { select: Record<string, boolean> }
    ]
    expect(select.daily_upload_size).toBe(true)
    expect(select).not.toHaveProperty('daily_image_count')
  })
})
