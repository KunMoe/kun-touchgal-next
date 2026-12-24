import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { countMock, sampleMock, byIdMock, fallbackMock, visibilityMock } =
  vi.hoisted(() => ({
    countMock: vi.fn(),
    sampleMock: vi.fn(),
    byIdMock: vi.fn(),
    fallbackMock: vi.fn(),
    visibilityMock: vi.fn()
  }))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    game: {
      count: countMock,
      all: sampleMock,
      // 按抽到的 id 取 unique_id, 与取第一条可见作品的回退是两条查询
      first: (args: { where: { id?: number } }) =>
        args.where.id === undefined ? fallbackMock(args) : byIdMock(args)
    }
  })
)

// kunRoute 的 optional 经 verifyHeaderCookie 读同一个上下文的 viewer
vi.mock('~/server/viewer/fromRequest', () => ({
  viewerContextFromRequest: () => ({
    visibility: visibilityMock,
    viewer: async () => null
  })
}))

import { GET } from '~/app/api/home/random/route'

const request = new Request('http://localhost') as unknown as Parameters<
  typeof GET
>[0]

describe('/api/home/random', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    visibilityMock.mockResolvedValue({ contentLimit: 'sfw', blockedTagIds: [] })
    countMock.mockResolvedValue(10)
    sampleMock.mockResolvedValue([{ id: 42 }])
    byIdMock.mockResolvedValue({ unique_id: 'kun00042' })
    fallbackMock.mockResolvedValue({ unique_id: 'kun00001' })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns an error message when no game is visible', async () => {
    countMock.mockResolvedValue(0)

    const response = await GET(request)

    expect(await response.json()).toBe('未查询到文章')
    expect(sampleMock).not.toHaveBeenCalled()
    expect(fallbackMock).not.toHaveBeenCalled()
  })

  it('samples by offset over id only, then resolves unique_id by id', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)

    const response = await GET(request)

    expect(await response.json()).toEqual({ uniqueId: 'kun00042' })
    // select 只取 id 是 Index Only Scan 的前提, 防止退回 select unique_id
    expect(sampleMock).toHaveBeenCalledWith({
      where: { content_limit: 'sfw' },
      orderBy: [{ id: 'asc' }],
      offset: 5,
      limit: 1,
      select: { id: true }
    })
    expect(byIdMock).toHaveBeenCalledWith({
      where: { id: 42 },
      select: { unique_id: true }
    })
    expect(fallbackMock).not.toHaveBeenCalled()
  })

  it('falls back to the first visible game when the offset row was deleted concurrently', async () => {
    sampleMock.mockResolvedValue([])

    const response = await GET(request)

    expect(await response.json()).toEqual({ uniqueId: 'kun00001' })
    expect(byIdMock).not.toHaveBeenCalled()
    expect(fallbackMock).toHaveBeenCalledWith({
      where: { content_limit: 'sfw' },
      orderBy: [{ id: 'asc' }],
      select: { unique_id: true }
    })
  })

  it('falls back to the first visible game when the sampled id vanishes between the two queries', async () => {
    byIdMock.mockResolvedValue(null)

    const response = await GET(request)

    expect(await response.json()).toEqual({ uniqueId: 'kun00001' })
    expect(fallbackMock).toHaveBeenCalledTimes(1)
  })

  it('returns an error message when even the fallback finds nothing', async () => {
    sampleMock.mockResolvedValue([])
    fallbackMock.mockResolvedValue(null)

    const response = await GET(request)

    expect(await response.json()).toBe('未查询到文章')
  })
})
