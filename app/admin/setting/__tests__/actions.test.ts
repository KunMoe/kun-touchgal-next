import { beforeEach, describe, expect, it, vi } from 'vitest'

// 后台设置页的表单拿这里读到的值预填, 管理员点「应用设置」就把表单整份存回去。所以后台的读取
// 读不到就该报错, 不能像面向访客的读取 (getRedirectConfigOrFactory) 那样回出厂默认: 否则 Redis
// 出故障的那一阵, 管理员看到的是出厂值, 一点应用就把它存成了真实设置

const { verifySuperAdminMock, getKvMock, setKvMock, findSettingMock } =
  vi.hoisted(() => ({
    verifySuperAdminMock: vi.fn(),
    getKvMock: vi.fn(),
    setKvMock: vi.fn(),
    findSettingMock: vi.fn()
  }))

vi.mock('~/utils/actions/parseSuperAdminAction', () => ({
  verifySuperAdmin: verifySuperAdminMock
}))

vi.mock('~/lib/redis', () => ({ getKv: getKvMock, setKv: setKvMock }))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    admin_setting: { first: findSettingMock }
  })
)

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))

// 同一个文件里另两个读取器的依赖, 这里用不到
vi.mock('~/app/api/admin/setting/register/service', () => ({
  getDisableRegisterStatus: vi.fn()
}))
vi.mock('~/app/api/admin/setting/moderation/service', () => ({
  getModerationSetting: vi.fn()
}))

import {
  kunGetDlsiteConfigActions,
  kunGetRedirectConfigActions
} from '~/app/admin/setting/actions'

const savedConfig = {
  enableRedirect: false,
  excludedDomains: ['example.com'],
  delaySeconds: 12
}

beforeEach(() => {
  vi.resetAllMocks()
  verifySuperAdminMock.mockResolvedValue(null)
  getKvMock.mockResolvedValue(JSON.stringify(savedConfig))
  findSettingMock.mockResolvedValue(null)
})

describe('后台设置页读外链跳转设置', () => {
  it('读到保存着的值', async () => {
    await expect(kunGetRedirectConfigActions()).resolves.toEqual(savedConfig)
  })

  it.each([
    ['Redis', () => getKvMock.mockRejectedValue(new Error('redis down'))],
    [
      '库',
      () => {
        getKvMock.mockResolvedValue(null)
        findSettingMock.mockRejectedValue(new Error('db down'))
      }
    ]
  ])('%s 读不到时报错, 不回出厂默认', async (_name, arrange) => {
    arrange()

    await expect(kunGetRedirectConfigActions()).rejects.toThrow(/down$/)
  })

  it('不是超级管理员时回拒绝文案, 不读设置', async () => {
    verifySuperAdminMock.mockResolvedValue('本页面仅超级管理员可访问')

    await expect(kunGetRedirectConfigActions()).resolves.toBe(
      '本页面仅超级管理员可访问'
    )
    expect(getKvMock).not.toHaveBeenCalled()
  })
})

// DLsite 推广设置同理: 读不到时回出厂默认 (两项都空), 管理员一点应用就把推广 ID 清掉了
describe('后台设置页读 DLsite 推广设置', () => {
  const savedDlsite = {
    couponLink: 'https://www.dlsite.com/home/campaign/coupon',
    affiliateId: 'touchgal'
  }

  beforeEach(() => {
    getKvMock.mockResolvedValue(JSON.stringify(savedDlsite))
  })

  it('读到保存着的值', async () => {
    await expect(kunGetDlsiteConfigActions()).resolves.toEqual(savedDlsite)
    expect(getKvMock).toHaveBeenCalledWith('admin:config:dlsite')
  })

  it.each([
    ['Redis', () => getKvMock.mockRejectedValue(new Error('redis down'))],
    [
      '库',
      () => {
        getKvMock.mockResolvedValue(null)
        findSettingMock.mockRejectedValue(new Error('db down'))
      }
    ]
  ])('%s 读不到时报错, 不回出厂默认', async (_name, arrange) => {
    arrange()

    await expect(kunGetDlsiteConfigActions()).rejects.toThrow(/down$/)
  })

  it('不是超级管理员时回拒绝文案, 不读设置', async () => {
    verifySuperAdminMock.mockResolvedValue('本页面仅超级管理员可访问')

    await expect(kunGetDlsiteConfigActions()).resolves.toBe(
      '本页面仅超级管理员可访问'
    )
    expect(getKvMock).not.toHaveBeenCalled()
  })
})
