import { beforeEach, describe, expect, it, vi } from 'vitest'
import { adminUpdateRedirectSchema } from '~/validations/admin'

const {
  kunParsePutBodyMock,
  verifyHeaderCookieMock,
  getKvMock,
  setKvMock,
  findSettingMock,
  upsertSettingMock,
  createLogMock,
  readFileMock,
  resolveRuntimeFileMock,
  invalidateAllUserSessionsMock
} = vi.hoisted(() => ({
  kunParsePutBodyMock: vi.fn(),
  verifyHeaderCookieMock: vi.fn(),
  getKvMock: vi.fn(),
  setKvMock: vi.fn(),
  findSettingMock: vi.fn(),
  upsertSettingMock: vi.fn(),
  createLogMock: vi.fn(),
  readFileMock: vi.fn(),
  resolveRuntimeFileMock: vi.fn(),
  invalidateAllUserSessionsMock: vi.fn()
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

vi.mock('~/lib/redis', () => ({
  getKv: getKvMock,
  setKv: setKvMock
}))

// 读走顶层客户端; 写 (upsert 与审计) 在同一个事务里, 事务客户端与顶层客户端分开摆,
// 写落在顶层客户端上 (事务之外) 会因为没有这个方法而失败
const transactionClient = {
  admin_setting: { upsert: upsertSettingMock },
  admin_log: { create: createLogMock }
}

vi.mock('~/prisma/index', () => ({
  prisma: {
    admin_setting: { findUnique: findSettingMock },
    $transaction: async (
      run: (tx: typeof transactionClient) => Promise<unknown>
    ) => {
      events.push('transaction-start')
      const result = await run(transactionClient)
      events.push('transaction-commit')
      return result
    }
  }
}))

vi.mock('fs/promises', () => ({
  readFile: readFileMock
}))

vi.mock('~/lib/runtimePaths', () => ({
  resolveRuntimeFile: resolveRuntimeFileMock
}))

vi.mock('~/app/api/user/session/cache', () => ({
  invalidateAllUserSessions: invalidateAllUserSessionsMock
}))

import { GET, PUT } from '~/app/api/admin/setting/redirect/route'

const REDIS_KEY = 'admin:config:redirect'

const events: string[] = []

const savedConfig = {
  enableRedirect: true,
  excludedDomains: ['example.com'],
  delaySeconds: 3
}

const fileConfig = {
  enableRedirect: false,
  excludedDomains: [],
  delaySeconds: 5
}

const getRequest = new Request(
  'http://localhost/api/admin/setting/redirect'
) as unknown as Parameters<typeof GET>[0]

const putRequest = new Request('http://localhost/api/admin/setting/redirect', {
  method: 'PUT'
}) as unknown as Parameters<typeof PUT>[0]

beforeEach(() => {
  vi.resetAllMocks()
  events.length = 0
  verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 4, name: 'root' })
  kunParsePutBodyMock.mockResolvedValue(savedConfig)
  getKvMock.mockResolvedValue(null)
  findSettingMock.mockResolvedValue(null)
  upsertSettingMock.mockResolvedValue({})
  setKvMock.mockImplementation(async () => {
    events.push('redis')
  })
  createLogMock.mockResolvedValue({})
  readFileMock.mockResolvedValue(JSON.stringify(fileConfig))
  resolveRuntimeFileMock.mockReturnValue('/tmp/config/redirect.json')
  invalidateAllUserSessionsMock.mockImplementation(async () => {
    events.push('sessions')
  })
})

describe('GET /api/admin/setting/redirect', () => {
  it('returns the cached config on a redis hit without touching db or disk', async () => {
    getKvMock.mockResolvedValue(JSON.stringify(savedConfig))

    const response = await GET(getRequest)

    await expect(response.json()).resolves.toEqual(savedConfig)
    expect(findSettingMock).not.toHaveBeenCalled()
    expect(readFileMock).not.toHaveBeenCalled()
  })

  it('falls back to admin_setting on a redis miss and backfills the cache', async () => {
    findSettingMock.mockResolvedValue({ key: 'redirect', value: savedConfig })

    const response = await GET(getRequest)

    await expect(response.json()).resolves.toEqual(savedConfig)
    expect(findSettingMock).toHaveBeenCalledWith({
      where: { key: 'redirect' }
    })
    expect(setKvMock).toHaveBeenCalledWith(
      REDIS_KEY,
      JSON.stringify(savedConfig),
      86400
    )
    // 事实源在库中命中时绝不能再读构建期打包的旧文件
    expect(readFileMock).not.toHaveBeenCalled()
  })

  it('reads the factory default file only when both redis and db are empty', async () => {
    const response = await GET(getRequest)

    await expect(response.json()).resolves.toEqual(fileConfig)
    expect(readFileMock).toHaveBeenCalled()
    expect(setKvMock).toHaveBeenCalledWith(
      REDIS_KEY,
      JSON.stringify(fileConfig),
      86400
    )
  })

  it('rejects unauthenticated and low-role users', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    await expect((await GET(getRequest)).json()).resolves.toBe('用户未登录')

    verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 3 })
    await expect((await GET(getRequest)).json()).resolves.toBe(
      '本页面仅超级管理员可访问'
    )
    expect(getKvMock).not.toHaveBeenCalled()
  })
})

describe('PUT /api/admin/setting/redirect', () => {
  it('writes through to admin_setting, refreshes cache and invalidates sessions', async () => {
    const response = await PUT(putRequest)

    await expect(response.json()).resolves.toEqual({})
    expect(upsertSettingMock).toHaveBeenCalledWith({
      where: { key: 'redirect' },
      create: { key: 'redirect', value: savedConfig },
      update: { value: savedConfig }
    })
    expect(setKvMock).toHaveBeenCalledWith(
      REDIS_KEY,
      JSON.stringify(savedConfig),
      86400
    )
    expect(invalidateAllUserSessionsMock).toHaveBeenCalled()
  })

  // 跳转设置决定全站外链去哪里: 改动与审计同一个事务, 提交之后才刷缓存、失效会话
  it('records the change in the same transaction, before touching redis or sessions', async () => {
    await PUT(putRequest)

    expect(createLogMock.mock.calls).toEqual([
      [
        {
          data: {
            type: 'update',
            user_id: 1,
            actor_name: 'root',
            content: `管理员 root 更新了外链跳转设置\n\n${JSON.stringify(savedConfig)}`
          }
        }
      ]
    ])
    expect(events).toEqual([
      'transaction-start',
      'transaction-commit',
      'redis',
      'sessions'
    ])
  })

  it('leaves redis and sessions alone when the audit row cannot be written', async () => {
    createLogMock.mockRejectedValue(new Error('insert failed'))

    await expect(PUT(putRequest)).rejects.toThrow('insert failed')
    expect(setKvMock).not.toHaveBeenCalled()
    expect(invalidateAllUserSessionsMock).not.toHaveBeenCalled()
  })

  it('returns the validation error message without persisting anything', async () => {
    kunParsePutBodyMock.mockResolvedValue('跳转延时不能为负数')

    const response = await PUT(putRequest)

    await expect(response.json()).resolves.toBe('跳转延时不能为负数')
    expect(upsertSettingMock).not.toHaveBeenCalled()
    expect(setKvMock).not.toHaveBeenCalled()
  })

  // value 是 jsonb: 孤立代理会让 PG 拒收整条写入; JSON 请求体的 \u 转义能带进来
  it('writes lone surrogates as U+FFFD to the jsonb column and the cache', async () => {
    kunParsePutBodyMock.mockResolvedValue({
      ...savedConfig,
      excludedDomains: ['a\udc00.example', 'b.example']
    })

    await PUT(putRequest)

    const written = {
      ...savedConfig,
      excludedDomains: ['a\ufffd.example', 'b.example']
    }
    expect(upsertSettingMock).toHaveBeenCalledWith({
      where: { key: 'redirect' },
      create: { key: 'redirect', value: written },
      update: { value: written }
    })
    expect(setKvMock).toHaveBeenCalledWith(
      REDIS_KEY,
      JSON.stringify(written),
      86400
    )
  })

  it('rejects low-role users before persisting', async () => {
    verifyHeaderCookieMock.mockResolvedValue({ uid: 1, role: 3 })

    const response = await PUT(putRequest)

    await expect(response.json()).resolves.toBe('本页面仅超级管理员可访问')
    expect(upsertSettingMock).not.toHaveBeenCalled()
    expect(invalidateAllUserSessionsMock).not.toHaveBeenCalled()
  })
})

describe('adminUpdateRedirectSchema delaySeconds bounds', () => {
  const base = { enableRedirect: true, excludedDomains: [] }

  it('rejects negative and oversized delays', () => {
    expect(
      adminUpdateRedirectSchema.safeParse({ ...base, delaySeconds: -1 }).success
    ).toBe(false)
    expect(
      adminUpdateRedirectSchema.safeParse({ ...base, delaySeconds: 61 }).success
    ).toBe(false)
  })

  it('accepts delays within [0, 60]', () => {
    expect(
      adminUpdateRedirectSchema.safeParse({ ...base, delaySeconds: 0 }).success
    ).toBe(true)
    expect(
      adminUpdateRedirectSchema.safeParse({ ...base, delaySeconds: 60 }).success
    ).toBe(true)
  })
})
