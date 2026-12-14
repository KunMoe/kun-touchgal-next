import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '~/prisma/generated/prisma/client'
import { USER_FAVORITE_PATCH_FOLDER_LIMIT } from '~/config/user'
import { ADVISORY_DOMAIN } from '~/server/db/locks'

const { parsePostMock, parsePutMock, verifyHeaderCookieMock, rec } =
  await vi.hoisted(async () => ({
    parsePostMock: vi.fn(),
    parsePutMock: vi.fn(),
    verifyHeaderCookieMock: vi.fn(),
    rec: (
      await import('~/server/db/__tests__/recordingTransaction')
    ).recordingTransaction()
  }))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown) =>
      new Response(JSON.stringify(body), {
        headers: { 'content-type': 'application/json' }
      })
  }
}))

vi.mock('~/app/api/utils/parseQuery', () => ({
  kunParseGetQuery: vi.fn(),
  kunParsePostBody: parsePostMock,
  kunParsePutBody: parsePutMock,
  kunParseDeleteQuery: vi.fn()
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/server/patch/cache', () => ({
  bumpPatchFavoriteCacheVersion: vi.fn(),
  invalidatePatchFavoriteCaches: vi.fn()
}))

vi.mock('~/prisma/index', () => rec.module)

import { POST, PUT } from '~/app/api/user/profile/favorite/folder/route'

const LOCK_LABEL = '$executeRaw: SELECT pg_advisory_xact_lock(?::int, ?::int)'

const mockRequest = new Request('http://localhost') as unknown as Parameters<
  typeof POST
>[0]

const duplicateNameError = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test'
  })

const folderRow = {
  id: 3,
  name: '想玩',
  description: '',
  is_public: true,
  _count: { patch: 0 }
}

beforeEach(() => {
  vi.resetAllMocks()
  rec.reset()
  parsePostMock.mockResolvedValue({
    name: '想玩',
    description: '',
    isPublic: true
  })
  parsePutMock.mockResolvedValue({
    folderId: 3,
    name: '想玩',
    description: '',
    isPublic: true
  })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 42 })
  rec.on('user_patch_favorite_folder.count', 0)
  rec.on('user_patch_favorite_folder.create', folderRow)
  rec.on('user_patch_favorite_folder.updateMany', { count: 1 })
  rec.on('user_patch_favorite_folder.findUnique', folderRow)
})

describe('POST /api/user/profile/favorite/folder', () => {
  it('takes the per-user advisory lock before counting and creating inside one transaction', async () => {
    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toEqual({
      id: 3,
      name: '想玩',
      description: '',
      is_public: true,
      isAdd: false,
      _count: { patch: 0 }
    })

    expect(rec.outside).toEqual([])
    expect(rec.attempts).toHaveLength(1)
    expect(rec.attempts[0].committed).toBe(true)
    expect(rec.labels()).toEqual([
      LOCK_LABEL,
      'user_patch_favorite_folder.count',
      'user_patch_favorite_folder.create'
    ])
    expect(rec.argsOf(LOCK_LABEL)).toEqual([
      [ADVISORY_DOMAIN.favoriteFolderCreate, 42]
    ])
  })

  it('allows creating when current count is one below the limit', async () => {
    rec.on(
      'user_patch_favorite_folder.count',
      USER_FAVORITE_PATCH_FOLDER_LIMIT - 1
    )

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toMatchObject({ id: 3, name: '想玩' })
    expect(rec.attempts[0].committed).toBe(true)
  })

  it('rejects when current count is already at the limit (off-by-one boundary)', async () => {
    rec.on('user_patch_favorite_folder.count', USER_FAVORITE_PATCH_FOLDER_LIMIT)

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toBe(
      `您最多创建 ${USER_FAVORITE_PATCH_FOLDER_LIMIT} 个收藏文件夹`
    )

    expect(rec.attempts).toHaveLength(1)
    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(rec.labels()).toEqual([
      LOCK_LABEL,
      'user_patch_favorite_folder.count'
    ])
  })

  it('rejects when current count exceeds the limit', async () => {
    rec.on(
      'user_patch_favorite_folder.count',
      USER_FAVORITE_PATCH_FOLDER_LIMIT + 1
    )

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toBe(
      `您最多创建 ${USER_FAVORITE_PATCH_FOLDER_LIMIT} 个收藏文件夹`
    )

    expect(rec.attempts[0].rolledBack).toBe(true)
    expect(rec.labels()).toEqual([
      LOCK_LABEL,
      'user_patch_favorite_folder.count'
    ])
  })

  it('turns a duplicate-name P2002 into a business error', async () => {
    rec.on('user_patch_favorite_folder.create', () => {
      throw duplicateNameError()
    })

    const res = await POST(mockRequest)
    await expect(res.json()).resolves.toBe('您已有同名的收藏夹, 请更换名称')
    expect(rec.attempts[0].rolledBack).toBe(true)
  })

  it('does not swallow unrelated prisma errors', async () => {
    rec.on('user_patch_favorite_folder.create', () => {
      throw new Error('connection lost')
    })

    await expect(POST(mockRequest)).rejects.toThrow('connection lost')
    expect(rec.attempts[0].rolledBack).toBe(true)
  })
})

describe('PUT /api/user/profile/favorite/folder', () => {
  it('turns a duplicate-name P2002 on rename into a business error', async () => {
    rec.on('user_patch_favorite_folder.updateMany', () => {
      throw duplicateNameError()
    })

    const res = await PUT(mockRequest)
    await expect(res.json()).resolves.toBe('您已有同名的收藏夹, 请更换名称')
    expect(rec.outside.map((s) => s.label)).not.toContain(
      'user_patch_favorite_folder.findUnique'
    )
  })

  it('does not swallow unrelated prisma errors', async () => {
    rec.on('user_patch_favorite_folder.updateMany', () => {
      throw new Error('connection lost')
    })

    await expect(PUT(mockRequest)).rejects.toThrow('connection lost')
  })
})
