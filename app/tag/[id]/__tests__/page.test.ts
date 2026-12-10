import { beforeEach, describe, expect, it, vi } from 'vitest'

const { kunGetTagPageDataActionsMock } = vi.hoisted(() => ({
  kunGetTagPageDataActionsMock: vi.fn()
}))

vi.mock('~/app/tag/[id]/actions', () => ({
  kunGetTagMetadataActions: vi.fn(),
  kunGetTagPageDataActions: kunGetTagPageDataActionsMock
}))
vi.mock('~/app/tag/[id]/metadata', () => ({
  generateKunMetadataTemplate: vi.fn()
}))

// 子组件只作为元素类型出现, 不渲染; 替换掉以免拉进整套客户端组件
vi.mock('~/components/tag/detail/Container', () => ({
  TagDetailContainer: vi.fn(() => null)
}))
vi.mock('~/components/error/ErrorComponent', () => ({
  ErrorComponent: vi.fn(() => null)
}))
vi.mock('~/components/kun/Null', () => ({
  KunNull: vi.fn(() => null)
}))
vi.mock('~/components/kun/BreadcrumbTitle', () => ({
  KunBreadcrumbTitle: vi.fn(() => null)
}))

import TagPage from '~/app/tag/[id]/page'

beforeEach(() => {
  vi.resetAllMocks()
  kunGetTagPageDataActionsMock.mockResolvedValue({
    tag: { id: 1, name: '纯爱' },
    response: { galgames: [], total: 0 }
  })
})

describe('app/tag/[id]/page: 首屏查询', () => {
  // 地址栏不是列表状态 (站内没有生产者): Next 照样传来的 searchParams 不读,
  // 首屏总是默认查询的第 1 页, 与容器的初始 state 一致
  it('不读地址栏的筛选参数, 总是取默认查询的第 1 页', async () => {
    await TagPage({
      params: Promise.resolve({ id: '1' }),
      // 9 个参数都带上非默认值: 只回读其中一部分的回退也要变红
      searchParams: Promise.resolve({
        page: '2',
        sortField: 'rating',
        sortOrder: 'asc',
        selectedType: 'ADV',
        selectedLanguage: 'ja',
        selectedPlatform: 'windows',
        yearString: '["2020"]',
        monthString: '["01"]',
        minRatingCount: '5'
      })
    } as Parameters<typeof TagPage>[0])

    expect(kunGetTagPageDataActionsMock).toHaveBeenCalledWith({
      tagId: 1,
      page: 1,
      limit: 24,
      selectedType: 'all',
      selectedLanguage: 'all',
      selectedPlatform: 'all',
      sortField: 'resource_update_time',
      sortOrder: 'desc',
      yearString: '["all"]',
      monthString: '["all"]',
      minRatingCount: 0
    })
  })
})
