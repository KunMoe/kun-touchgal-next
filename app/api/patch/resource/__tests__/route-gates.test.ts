import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const {
  verifyHeaderCookieMock,
  userFindUniqueMock,
  resourceFindFirstMock,
  acquireKvLockMock,
  releaseKvLockMock,
  createPatchResourceMock,
  updatePatchResourceMock,
  deleteResourceMock,
  getPatchResourceMock
} = vi.hoisted(() => ({
  verifyHeaderCookieMock: vi.fn(),
  userFindUniqueMock: vi.fn(),
  resourceFindFirstMock: vi.fn(),
  acquireKvLockMock: vi.fn(),
  releaseKvLockMock: vi.fn(),
  createPatchResourceMock: vi.fn(),
  updatePatchResourceMock: vi.fn(),
  deleteResourceMock: vi.fn(),
  getPatchResourceMock: vi.fn()
}))

vi.mock('~/middleware/_verifyHeaderCookie', () => ({
  verifyHeaderCookie: verifyHeaderCookieMock
}))

vi.mock('~/prisma/index', () => ({
  prisma: {
    user: { findUnique: userFindUniqueMock },
    patch_resource: { findFirst: resourceFindFirstMock }
  }
}))

vi.mock('~/lib/log.server', () => ({ kunLog: vi.fn() }))
vi.mock('~/lib/redis', () => ({
  acquireKvLock: acquireKvLockMock,
  releaseKvLock: releaseKvLockMock
}))

// service 层各自有测试且签名正在改动, 这里只钉路由闸门: 断言是否走到 service 与传入的 input,
// 不断言 uid/role 的传法
vi.mock('~/app/api/patch/resource/create', () => ({
  createPatchResource: createPatchResourceMock
}))

vi.mock('~/app/api/patch/resource/update', () => ({
  updatePatchResource: updatePatchResourceMock
}))

vi.mock('~/app/api/patch/resource/delete', () => ({
  deleteResource: deleteResourceMock
}))

vi.mock('~/app/api/patch/resource/get', () => ({
  getPatchResource: getPatchResourceMock
}))

import { kunLog } from '~/lib/log.server'
import { DELETE, POST, PUT } from '~/app/api/patch/resource/route'

const UID = 7
const LOCK_TOKEN = 'lock-token'
const LOCK_KEY = `lock:patch:resource:create:${UID}`
const RESOURCE_ID = 9

const MOEMOEPOINT_ERROR = '仅限萌萌点不少于 20 的用户才可以发布资源'
const PENDING_ERROR =
  '您有至少一个 Galgame 资源在待审核阶段, 请等待审核结束后再发布资源'

const userLink = (overrides: Record<string, unknown> = {}) => ({
  storage: 'user',
  content: 'https://pan.example.com/s/abc',
  size: '1.5 GB',
  code: '',
  password: '',
  ...overrides
})

const touchgalLink = (overrides: Record<string, unknown> = {}) =>
  userLink({
    storage: 'touchgal',
    content: 'https://touchgal.example.com/f/1',
    ...overrides
  })

const createBody = (overrides: Record<string, unknown> = {}) => ({
  patchId: 42,
  section: 'galgame',
  name: '测试资源',
  note: '',
  links: [userLink()],
  type: ['game'],
  language: ['zh-Hans'],
  platform: ['windows'],
  emulatorType: [],
  modelName: '',
  ...overrides
})

const updateBody = (overrides: Record<string, unknown> = {}) => ({
  ...createBody(),
  resourceId: RESOURCE_ID,
  ...overrides
})

const jsonRequest = (method: 'POST' | 'PUT', body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/patch/resource', {
    method,
    body: JSON.stringify(body)
  })

const deleteRequest = (query: string) =>
  new NextRequest(`http://localhost/api/patch/resource?${query}`, {
    method: 'DELETE'
  })

const asPayload = (role: number) => ({ uid: UID, name: 'kun', role })

const asUserRow = (overrides: Record<string, unknown> = {}) => ({
  id: UID,
  role: 2,
  moemoepoint: 100,
  ...overrides
})

beforeEach(() => {
  vi.resetAllMocks()
  verifyHeaderCookieMock.mockResolvedValue(asPayload(2))
  userFindUniqueMock.mockResolvedValue(asUserRow())
  resourceFindFirstMock.mockResolvedValue(null)
  acquireKvLockMock.mockResolvedValue(LOCK_TOKEN)
  releaseKvLockMock.mockResolvedValue(true)
  createPatchResourceMock.mockResolvedValue({ id: 1, name: 'created' })
  updatePatchResourceMock.mockResolvedValue({
    id: RESOURCE_ID,
    name: 'updated'
  })
  deleteResourceMock.mockResolvedValue({})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /api/patch/resource 解析与鉴权', () => {
  it('请求体非法时返回校验消息, 且解析先于鉴权不读会话', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await POST(jsonRequest('POST', createBody({ links: [] })))

    expect(await res.json()).toBe('请至少添加一个资源链接')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(userFindUniqueMock).not.toHaveBeenCalled()
  })

  it('未登录返回 用户未登录, 不查用户行', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toBe('用户未登录')
    expect(userFindUniqueMock).not.toHaveBeenCalled()
    expect(createPatchResourceMock).not.toHaveBeenCalled()
  })
})

// 存储 × 分区 × 角色由 service 按 delta 执法 (见 storage-gate.test.ts)。路由不再自己判一遍:
// 这里只钉「路由不拦, 原样交给 service」
describe('POST /api/patch/resource 不在路由上判存储', () => {
  it.each([1, 2, 3, 4])(
    'role %i 提交 touchgal 链接: 路由不拦, 交给 service 判定',
    async (role) => {
      verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
      userFindUniqueMock.mockResolvedValue(asUserRow({ role }))
      const res = await POST(
        jsonRequest('POST', createBody({ links: [touchgalLink()] }))
      )

      expect(await res.json()).toEqual({ id: 1, name: 'created' })
      expect(createPatchResourceMock).toHaveBeenCalledTimes(1)
    }
  )

  it.each([1, 2, 3, 4])('role %i 不含 touchgal 链接时通过', async (role) => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
    userFindUniqueMock.mockResolvedValue(asUserRow({ role }))
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toEqual({ id: 1, name: 'created' })
    expect(createPatchResourceMock).toHaveBeenCalledTimes(1)
  })
})

describe('POST /api/patch/resource 用户行、萌萌点与待审资源', () => {
  it('用户行不存在返回 未找到该用户, 按会话 uid 查库', async () => {
    userFindUniqueMock.mockResolvedValue(null)
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toBe('未找到该用户')
    expect(userFindUniqueMock).toHaveBeenCalledWith({ where: { id: UID } })
    expect(resourceFindFirstMock).not.toHaveBeenCalled()
  })

  it.each([1, 2])('萌萌点 19 时 role %i 被拒', async (role) => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
    userFindUniqueMock.mockResolvedValue(asUserRow({ role, moemoepoint: 19 }))
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toBe(MOEMOEPOINT_ERROR)
    expect(resourceFindFirstMock).not.toHaveBeenCalled()
    expect(acquireKvLockMock).not.toHaveBeenCalled()
    expect(createPatchResourceMock).not.toHaveBeenCalled()
  })

  // 与上传初始化同一条门槛、同一项豁免: 能上传的管理员不会在发布这一步被拒
  it.each([3, 4])('萌萌点 19 时 role %i 豁免门槛', async (role) => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
    userFindUniqueMock.mockResolvedValue(asUserRow({ role, moemoepoint: 19 }))
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toEqual({ id: 1, name: 'created' })
  })

  it('role 4 带 touchgal 链接、萌萌点 19: 资源盘与萌萌点两道闸门都放行', async () => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(4))
    userFindUniqueMock.mockResolvedValue(
      asUserRow({ role: 4, moemoepoint: 19 })
    )
    const res = await POST(
      jsonRequest('POST', createBody({ links: [touchgalLink()] }))
    )

    expect(await res.json()).toEqual({ id: 1, name: 'created' })
  })

  it('豁免按会话里的角色判定, 萌萌点取库里的值', async () => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(3))
    userFindUniqueMock.mockResolvedValue(
      asUserRow({ role: 1, moemoepoint: 19 })
    )
    expect(
      await (await POST(jsonRequest('POST', createBody()))).json()
    ).toEqual({ id: 1, name: 'created' })

    verifyHeaderCookieMock.mockResolvedValue(asPayload(2))
    userFindUniqueMock.mockResolvedValue(
      asUserRow({ role: 4, moemoepoint: 19 })
    )
    expect(await (await POST(jsonRequest('POST', createBody()))).json()).toBe(
      MOEMOEPOINT_ERROR
    )
  })

  it.each([1, 2, 3, 4])('萌萌点 20 时 role %i 通过', async (role) => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
    userFindUniqueMock.mockResolvedValue(asUserRow({ role, moemoepoint: 20 }))
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toEqual({ id: 1, name: 'created' })
  })

  it.each([1, 2, 3, 4])(
    '有待审资源时 role %i 同样在持锁下被拒 (无角色豁免), 不调用 service 并释放锁',
    async (role) => {
      verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
      userFindUniqueMock.mockResolvedValue(asUserRow({ role }))
      resourceFindFirstMock.mockResolvedValue({ id: 3 })
      const res = await POST(jsonRequest('POST', createBody()))

      expect(await res.json()).toBe(PENDING_ERROR)
      expect(acquireKvLockMock).toHaveBeenCalledWith(LOCK_KEY, 300)
      expect(resourceFindFirstMock).toHaveBeenCalledWith({
        where: { user_id: UID, status: 2 },
        select: { id: true }
      })
      expect(acquireKvLockMock.mock.invocationCallOrder[0]).toBeLessThan(
        resourceFindFirstMock.mock.invocationCallOrder[0]
      )
      expect(resourceFindFirstMock.mock.invocationCallOrder[0]).toBeLessThan(
        releaseKvLockMock.mock.invocationCallOrder[0]
      )
      expect(createPatchResourceMock).not.toHaveBeenCalled()
      expect(releaseKvLockMock).toHaveBeenCalledWith(LOCK_KEY, LOCK_TOKEN)
    }
  )
})

describe('POST /api/patch/resource 提交锁', () => {
  it('取锁抛错返回服务暂不可用, 不查待审、不创建也不释放', async () => {
    const error = new Error('redis down')
    acquireKvLockMock.mockRejectedValue(error)
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toBe('资源提交服务暂时不可用, 请稍后重试')
    expect(kunLog).toHaveBeenCalledExactlyOnceWith(
      'lock.failed',
      { lock: 'patch.resource.create', op: 'acquire' },
      error
    )
    expect(resourceFindFirstMock).not.toHaveBeenCalled()
    expect(createPatchResourceMock).not.toHaveBeenCalled()
    expect(releaseKvLockMock).not.toHaveBeenCalled()
  })

  it('锁已被占用返回请勿重复点击, 不查待审、不创建也不释放', async () => {
    acquireKvLockMock.mockResolvedValue(null)
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toBe('资源正在提交中, 请勿重复点击')
    expect(resourceFindFirstMock).not.toHaveBeenCalled()
    expect(createPatchResourceMock).not.toHaveBeenCalled()
    expect(releaseKvLockMock).not.toHaveBeenCalled()
  })

  it('成功时按用户加 300 秒锁, 在锁内先查待审再调 service, 最后释放同一把锁', async () => {
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toEqual({ id: 1, name: 'created' })
    expect(acquireKvLockMock).toHaveBeenCalledWith(LOCK_KEY, 300)
    expect(createPatchResourceMock).toHaveBeenCalledTimes(1)
    expect(createPatchResourceMock.mock.calls[0][0]).toEqual(createBody())
    expect(releaseKvLockMock).toHaveBeenCalledWith(LOCK_KEY, LOCK_TOKEN)
    expect(acquireKvLockMock.mock.invocationCallOrder[0]).toBeLessThan(
      resourceFindFirstMock.mock.invocationCallOrder[0]
    )
    expect(resourceFindFirstMock.mock.invocationCallOrder[0]).toBeLessThan(
      createPatchResourceMock.mock.invocationCallOrder[0]
    )
    expect(createPatchResourceMock.mock.invocationCallOrder[0]).toBeLessThan(
      releaseKvLockMock.mock.invocationCallOrder[0]
    )
  })

  it('锁内查待审抛错时异常向上冒泡, 但锁仍被释放', async () => {
    resourceFindFirstMock.mockRejectedValue(new Error('db down'))

    await expect(POST(jsonRequest('POST', createBody()))).rejects.toThrow(
      'db down'
    )
    expect(createPatchResourceMock).not.toHaveBeenCalled()
    expect(releaseKvLockMock).toHaveBeenCalledWith(LOCK_KEY, LOCK_TOKEN)
  })

  it('并发提交场景: 请求 B 在 A 落库前发起、在进入取锁前被延迟到 A 释放锁之后, 锁内查待审可见 A 的记录并拒绝', async () => {
    let lockHolder: string | null = null
    let awaitingApprovalRow: { id: number } | null = null
    let seq = 0
    let acquireCalls = 0

    let bReachedAcquire!: () => void
    const bAtAcquire = new Promise<void>((resolve) => {
      bReachedAcquire = resolve
    })
    let releaseBIntoAcquire!: () => void

    acquireKvLockMock.mockImplementation(async () => {
      const callIndex = ++acquireCalls
      // 模拟跨实例调度延迟: 请求 B 在 A 尚未落库时已发起, 直到 A 落库并释放锁后才到达 Redis SET NX
      // 若 findFirst 在锁外, B 在此之前就已读到 null 并越过闸门
      if (callIndex === 2) {
        bReachedAcquire()
        await new Promise<void>((resolve) => {
          releaseBIntoAcquire = resolve
        })
      }
      if (lockHolder) {
        return null
      }
      lockHolder = `token-${++seq}`
      return lockHolder
    })
    releaseKvLockMock.mockImplementation(async (_key, token) => {
      if (lockHolder === token) {
        lockHolder = null
      }
      return true
    })
    resourceFindFirstMock.mockImplementation(async () => awaitingApprovalRow)

    let resolveCreateA!: () => void
    const createAStarted = new Promise<void>((resolve) => {
      createPatchResourceMock.mockImplementationOnce(async () => {
        resolve()
        await new Promise<void>((done) => {
          resolveCreateA = done
        })
        awaitingApprovalRow = { id: 1 }
        return { id: 1, status: 2 }
      })
    })

    // 请求 A 拿锁并进入 createPatchResource (尚未落库)
    const reqA = POST(jsonRequest('POST', createBody()))
    await createAStarted

    // 请求 B 在 A 尚未落库时并发发起, 到达 acquireKvLock 之前暂停
    const reqB = POST(jsonRequest('POST', createBody()))
    await bAtAcquire

    // 此时 A 落库 status=2 并释放锁
    resolveCreateA()
    const resA = await reqA
    expect(await resA.json()).toEqual({ id: 1, status: 2 })

    // B 恢复并拿到锁: 查待审发生在拿锁之后, 可见 A 已提交的 status=2 行, 不进入 service
    releaseBIntoAcquire()
    const resB = await reqB
    expect(await resB.json()).toBe(PENDING_ERROR)
    expect(createPatchResourceMock).toHaveBeenCalledTimes(1)
  })

  it('service 返回错误串时原样返回并释放锁', async () => {
    createPatchResourceMock.mockResolvedValue('Galgame 不存在')
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toBe('Galgame 不存在')
    expect(releaseKvLockMock).toHaveBeenCalledWith(LOCK_KEY, LOCK_TOKEN)
  })

  it('service 抛错时异常向上冒泡, 但锁仍被释放', async () => {
    createPatchResourceMock.mockRejectedValue(new Error('boom'))

    await expect(POST(jsonRequest('POST', createBody()))).rejects.toThrow(
      'boom'
    )
    expect(releaseKvLockMock).toHaveBeenCalledWith(LOCK_KEY, LOCK_TOKEN)
  })

  it('释放锁失败只记日志, 不影响已有响应', async () => {
    const error = new Error('redis down')
    releaseKvLockMock.mockRejectedValue(error)
    const res = await POST(jsonRequest('POST', createBody()))

    expect(await res.json()).toEqual({ id: 1, name: 'created' })
    expect(kunLog).toHaveBeenCalledExactlyOnceWith(
      'lock.failed',
      { lock: 'patch.resource.create', op: 'release' },
      error
    )
  })
})

describe('PUT /api/patch/resource 闸门', () => {
  it('请求体非法时返回校验消息, 且解析先于鉴权不读会话', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await PUT(jsonRequest('PUT', updateBody({ links: [] })))

    expect(await res.json()).toBe('请至少添加一个资源链接')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(updatePatchResourceMock).not.toHaveBeenCalled()
  })

  it('未登录返回 用户未登录, 不调 service', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await PUT(jsonRequest('PUT', updateBody()))

    expect(await res.json()).toBe('用户未登录')
    expect(updatePatchResourceMock).not.toHaveBeenCalled()
  })

  it.each([1, 2, 3, 4])(
    'role %i 提交 touchgal 链接: 路由不拦, 原样带回的存量链接由 service 按 delta 判定',
    async (role) => {
      verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
      const body = updateBody({
        links: [
          userLink({ id: 4, content: 'https://pan.example.com/s/edited' }),
          touchgalLink({ id: 5 })
        ]
      })
      const res = await PUT(jsonRequest('PUT', body))

      expect(await res.json()).toEqual({ id: RESOURCE_ID, name: 'updated' })
      expect(updatePatchResourceMock).toHaveBeenCalledTimes(1)
      expect(updatePatchResourceMock.mock.calls[0][0]).toEqual(body)
    }
  )

  // 发布前打开的旧页面把上传 token 或库里的校验码放在 hash 里回传: 不拦的话 hash 被当作
  // 多余的键丢掉, 换文件的请求会被当成沿用原文件
  it('旧页面在对象存储链接上回传非空 hash: 提示刷新, 不调 service', async () => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(2))
    const res = await PUT(
      jsonRequest(
        'PUT',
        updateBody({
          links: [
            {
              id: 4,
              storage: 's3',
              hash: 'upload-token',
              content: '',
              size: '1 MB',
              code: '',
              password: ''
            }
          ]
        })
      )
    )

    expect(await res.json()).toBe('页面版本已更新, 请刷新后重试')
    expect(updatePatchResourceMock).not.toHaveBeenCalled()
  })

  it('对象存储链接只把 id、uploadToken、提取码、解压码交给 service', async () => {
    verifyHeaderCookieMock.mockResolvedValue(asPayload(2))
    const res = await PUT(
      jsonRequest(
        'PUT',
        updateBody({
          links: [
            {
              id: 4,
              storage: 's3',
              uploadToken: 'upload-token',
              hash: '',
              content: 'https://evil.example/file',
              size: '999 GB',
              code: 'c',
              password: 'p'
            }
          ]
        })
      )
    )

    expect(await res.json()).toEqual({ id: RESOURCE_ID, name: 'updated' })
    expect(updatePatchResourceMock.mock.calls[0][0].links).toEqual([
      {
        id: 4,
        storage: 's3',
        uploadToken: 'upload-token',
        hash: '',
        code: 'c',
        password: 'p'
      }
    ])
  })

  it.each([1, 2, 3, 4])(
    'role %i 不含 touchgal 链接时直接交给 service (路由没有角色闸门)',
    async (role) => {
      verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
      const res = await PUT(jsonRequest('PUT', updateBody()))

      expect(await res.json()).toEqual({ id: RESOURCE_ID, name: 'updated' })
      expect(updatePatchResourceMock).toHaveBeenCalledTimes(1)
      expect(updatePatchResourceMock.mock.calls[0][0]).toEqual(updateBody())
    }
  )

  it('同一个链接 id 提交两次在校验层就被拒, 不读会话也不到 service', async () => {
    const res = await PUT(
      jsonRequest(
        'PUT',
        updateBody({ links: [userLink({ id: 4 }), userLink({ id: 4 })] })
      )
    )

    expect(await res.json()).toBe('同一条资源链接不能重复提交, 请刷新后重试')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(updatePatchResourceMock).not.toHaveBeenCalled()
  })

  it('PUT 不查用户行、不看萌萌点与待审资源、不加锁', async () => {
    userFindUniqueMock.mockResolvedValue(asUserRow({ moemoepoint: 0 }))
    resourceFindFirstMock.mockResolvedValue({ id: 3 })
    const res = await PUT(jsonRequest('PUT', updateBody()))

    expect(await res.json()).toEqual({ id: RESOURCE_ID, name: 'updated' })
    expect(userFindUniqueMock).not.toHaveBeenCalled()
    expect(resourceFindFirstMock).not.toHaveBeenCalled()
    expect(acquireKvLockMock).not.toHaveBeenCalled()
  })

  it('service 返回错误串时原样返回', async () => {
    updatePatchResourceMock.mockResolvedValue('未找到该资源')
    const res = await PUT(jsonRequest('PUT', updateBody()))

    expect(await res.json()).toBe('未找到该资源')
  })
})

describe('DELETE /api/patch/resource 闸门', () => {
  it('resourceId 非数字时返回校验消息, 且解析先于鉴权不读会话', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await DELETE(deleteRequest('resourceId=abc'))

    expect(await res.json()).toBe('资源 ID 无效')
    expect(verifyHeaderCookieMock).not.toHaveBeenCalled()
    expect(deleteResourceMock).not.toHaveBeenCalled()
  })

  it('未登录返回 用户未登录, 不调 service', async () => {
    verifyHeaderCookieMock.mockResolvedValue(null)
    const res = await DELETE(deleteRequest(`resourceId=${RESOURCE_ID}`))

    expect(await res.json()).toBe('用户未登录')
    expect(deleteResourceMock).not.toHaveBeenCalled()
  })

  it.each([1, 2, 3, 4])(
    'role %i 直接交给 service (路由层无角色闸门)',
    async (role) => {
      verifyHeaderCookieMock.mockResolvedValue(asPayload(role))
      const res = await DELETE(deleteRequest(`resourceId=${RESOURCE_ID}`))

      expect(await res.json()).toEqual({})
      expect(deleteResourceMock).toHaveBeenCalledTimes(1)
      expect(deleteResourceMock.mock.calls[0][0]).toEqual({
        resourceId: RESOURCE_ID
      })
    }
  )

  it('service 返回错误串时原样返回', async () => {
    deleteResourceMock.mockResolvedValue('您没有权限删除该资源')
    const res = await DELETE(deleteRequest(`resourceId=${RESOURCE_ID}`))

    expect(await res.json()).toBe('您没有权限删除该资源')
  })
})
