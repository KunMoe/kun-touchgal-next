import { beforeEach, describe, expect, it, vi } from 'vitest'

const { pageDataMock, dlsiteConfigMock } = vi.hoisted(() => ({
  pageDataMock: vi.fn(),
  dlsiteConfigMock: vi.fn()
}))

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: vi.fn()
}))
vi.mock('~/utils/actions/verifyHeaderCookie', () => ({
  verifyHeaderCookie: async () => null
}))
vi.mock('~/server/viewer/fromHeaders', () => ({
  getViewerContext: async () => ({
    visibility: async () => ({ contentLimit: 'sfw' })
  })
}))
vi.mock('~/app/[id]/actions', () => ({
  kunGetGamePageDataActions: pageDataMock,
  kunUpdateGameViewsActions: vi.fn(),
  kunGetDlsiteConfigActions: dlsiteConfigMock
}))
vi.mock('~/app/[id]/metadata', () => ({
  generateKunMetadataTemplate: vi.fn()
}))
// 子组件只作为元素类型出现, 不渲染
vi.mock('~/components/game/header/Container', () => ({
  GameHeaderContainer: vi.fn(() => null)
}))
vi.mock('~/components/kun/BreadcrumbTitle', () => ({
  KunBreadcrumbTitle: vi.fn(() => null)
}))

import GamePage from '~/app/[id]/page'
import { GameHeaderContainer } from '~/components/game/header/Container'

interface RenderedElement {
  type: unknown
  props: Record<string, unknown> & { children?: unknown }
}

const GAME_ID = 'abcd1234'
const pageData = (fields: Record<string, unknown>) => ({
  game: {
    uniqueId: GAME_ID,
    name: '鲲',
    alias: [],
    platform: ['windows'],
    contentLimit: 'sfw',
    ...fields
  },
  intro: {}
})

// 页面交给页头的购买入口: 条目的三个字段与后台的 DLsite 推广设置在服务端拼好 (规则在
// utils/game/purchaseLink.ts, 这里只钉接线)
const renderPurchaseLinks = async () => {
  const page = (await GamePage({
    params: Promise.resolve({ id: GAME_ID })
  })) as RenderedElement
  const children = page.props.children as RenderedElement[]
  const header = children.find((child) => child.type === GameHeaderContainer)
  expect(header).toBeDefined()
  return header!.props.purchaseLinks
}

beforeEach(() => {
  vi.resetAllMocks()
  dlsiteConfigMock.mockResolvedValue({ couponLink: '', affiliateId: '' })
})

describe('app/[id]/page: 购买入口', () => {
  it('条目的三个字段与后台的推广设置拼成按序的购买入口', async () => {
    pageDataMock.mockResolvedValue(
      pageData({
        dlsiteCode: 'RJ01234567',
        steamId: 1234560,
        officialLink: 'https://example.com/buy'
      })
    )
    dlsiteConfigMock.mockResolvedValue({
      couponLink: 'https://example.com/coupon',
      affiliateId: 'touchgal'
    })

    await expect(renderPurchaseLinks()).resolves.toEqual([
      { kind: 'coupon', href: 'https://example.com/coupon' },
      {
        kind: 'dlsite',
        href: 'https://www.dlsite.com/maniax/dlaf/=/t/s/link/work/aid/touchgal/id/RJ01234567.html'
      },
      { kind: 'steam', href: 'https://store.steampowered.com/app/1234560' },
      { kind: 'official', href: 'https://example.com/buy' }
    ])
  })

  it('条目没有任何购买入口时交出空数组 (页头据此不渲染按钮)', async () => {
    pageDataMock.mockResolvedValue(
      pageData({ dlsiteCode: null, steamId: null, officialLink: null })
    )
    dlsiteConfigMock.mockResolvedValue({
      couponLink: 'https://example.com/coupon',
      affiliateId: 'touchgal'
    })

    await expect(renderPurchaseLinks()).resolves.toEqual([])
  })
})
