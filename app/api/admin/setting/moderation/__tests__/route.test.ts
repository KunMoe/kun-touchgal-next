import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  KUN_MODERATION_DRY_RUN_KEY,
  KUN_MODERATION_ENABLED_KEY
} from '~/config/redis'

const {
  kunParsePutBodyMock,
  verifyHeaderCookieMock,
  createAdminLogMock,
  setKvMock,
  delKvMock,
  getSettingMock,
  clearConfigCacheMock
} = vi.hoisted(() => ({
  kunParsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  createAdminLogMock: vi.fn(),
  setKvMock: vi.fn(),
  delKvMock: vi.fn(),
  getSettingMock: vi.fn(),
  clearConfigCacheMock: vi.fn()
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
  kunParsePutBody: kunParsePutBodyMock
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

// 没有 user: 操作者取自会话 (kunRoute 的 actor), 路由不再为拼文案重查 user, 重查即抛错
vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    admin_log: { create: createAdminLogMock }
  })
)

vi.mock('~/lib/redis', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/lib/redis')>()),
  setKv: setKvMock,
  delKv: delKvMock
}))

vi.mock('~/app/api/admin/setting/moderation/service', () => ({
  getModerationSetting: getSettingMock
}))

vi.mock('~/server/moderation/config', () => ({
  clearModerationConfigCache: clearConfigCacheMock
}))

import { PUT } from '~/app/api/admin/setting/moderation/route'

const request = new Request('http://localhost/api/admin/setting/moderation', {
  method: 'PUT'
}) as unknown as Parameters<typeof PUT>[0]

beforeEach(() => {
  vi.resetAllMocks()
  kunParsePutBodyMock.mockResolvedValue({ enabled: true, dryRun: false })
  verifyHeaderCookieMock.mockResolvedValue({ uid: 99, role: 4, name: 'admin' })
  getSettingMock.mockResolvedValue({ enabled: false, dryRun: true })
  setKvMock.mockResolvedValue(undefined)
  delKvMock.mockResolvedValue(undefined)
  createAdminLogMock.mockResolvedValue({})
})

describe('PUT /api/admin/setting/moderation', () => {
  it('写入 Redis 并清掉配置缓存之后记审计', async () => {
    const response = await PUT(request)

    await expect(response.json()).resolves.toEqual({})
    expect(setKvMock).toHaveBeenCalledExactlyOnceWith(
      KUN_MODERATION_ENABLED_KEY,
      'true'
    )
    expect(delKvMock).toHaveBeenCalledExactlyOnceWith(
      KUN_MODERATION_DRY_RUN_KEY
    )
    expect(clearConfigCacheMock).toHaveBeenCalledTimes(1)
    expect(createAdminLogMock).toHaveBeenCalledExactlyOnceWith({
      data: {
        type: 'update',
        user_id: 99,
        actor_name: 'admin',
        content:
          '管理员 admin 更新了 AI 审核设置\n启用审核: false -> true\n灰度模式: true -> false'
      }
    })
    expect(clearConfigCacheMock.mock.invocationCallOrder[0]).toBeLessThan(
      createAdminLogMock.mock.invocationCallOrder[0]
    )
  })
})
