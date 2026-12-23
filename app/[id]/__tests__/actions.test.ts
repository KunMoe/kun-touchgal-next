import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  getGamePageDataMock,
  verifyHeaderCookieMock,
  getDlsiteConfigOrFactoryMock
} = vi.hoisted(() => ({
  getGamePageDataMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  getDlsiteConfigOrFactoryMock: vi.fn()
}))

// 请求级缓存换成直通, 用例之间不共享结果
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T>(fn: T) => fn
}))

vi.mock('~/utils/actions/verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/app/api/game/pageData', () => ({
  getGamePageData: getGamePageDataMock
}))

vi.mock('~/server/game/views/put', () => ({
  updateGameViews: vi.fn()
}))

vi.mock('~/app/api/admin/setting/dlsite/getDlsiteConfig', () => ({
  getDlsiteConfigOrFactory: getDlsiteConfigOrFactoryMock
}))

import {
  kunGetDlsiteConfigActions,
  kunGetGamePageDataActions
} from '../actions'

// next/navigation 的 notFound() 抛出的错误 (文档写明的 digest), 这里用真实实现
const NOT_FOUND = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }
const PAYLOAD = { uid: 7, name: 'kun', role: 1 }
const PAGE_DATA = { game: { id: 1, uniqueId: 'abcd1234' }, intro: {} }

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue(PAYLOAD)
  getGamePageDataMock.mockResolvedValue(PAGE_DATA)
})

describe('kunGetGamePageDataActions', () => {
  it('作品存在时以当前会话读取并原样返回', async () => {
    await expect(kunGetGamePageDataActions('abcd1234')).resolves.toBe(PAGE_DATA)
    expect(getGamePageDataMock).toHaveBeenCalledWith(
      { uniqueId: 'abcd1234' },
      PAYLOAD
    )
  })

  it('作品不存在时以 notFound 结束', async () => {
    getGamePageDataMock.mockResolvedValue(null)

    await expect(kunGetGamePageDataActions('abcd1234')).rejects.toMatchObject(
      NOT_FOUND
    )
  })

  it.each(['abc', 'abcd12345'])(
    'id 形状不对 (%s) 时以 notFound 结束, 不读会话不查库',
    async (uniqueId) => {
      await expect(kunGetGamePageDataActions(uniqueId)).rejects.toMatchObject(
        NOT_FOUND
      )
      expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
      expect(getGamePageDataMock).not.toHaveBeenCalled()
    }
  )
})

describe('kunGetDlsiteConfigActions', () => {
  // 面向访客的读取: 用读不到就按没配置算的那一个, 不用后台那个会抛错的
  it('取访客用的 DLsite 推广设置, 不读会话', async () => {
    const config = { couponLink: 'https://example.com/c', affiliateId: 'kun' }
    getDlsiteConfigOrFactoryMock.mockResolvedValue(config)

    await expect(kunGetDlsiteConfigActions()).resolves.toBe(config)
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
  })
})
