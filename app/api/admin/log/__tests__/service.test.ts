import { beforeEach, describe, expect, it, vi } from 'vitest'

const { findLogsMock, countLogsMock } = vi.hoisted(() => ({
  findLogsMock: vi.fn(),
  countLogsMock: vi.fn()
}))

vi.mock('~/prisma/index', async () =>
  (await import('~/prisma/__tests__/support/prismaDouble')).prismaModule({
    admin_log: { all: findLogsMock, count: countLogsMock }
  })
)

import { getLog } from '~/app/api/admin/log/service'

const created = new Date('2026-11-30T00:00:00Z')

beforeEach(() => {
  vi.resetAllMocks()
  countLogsMock.mockResolvedValue(3)
})

describe('getLog', () => {
  it('按写入序倒序分页, 带出操作者与写入时记下的名字', async () => {
    findLogsMock.mockResolvedValue([
      {
        id: 3,
        type: 'update',
        content: '在任管理员的操作',
        created,
        actor_name: 'root',
        user: { id: 1, name: 'root-改名之后', avatar: 'a.avif' }
      },
      // 账号已删除: user 为空, 认人靠名称快照
      {
        id: 2,
        type: 'delete',
        content: '已离任管理员的操作',
        created,
        actor_name: 'former-admin',
        user: null
      },
      // 迁移 0022 之前写入、账号又已删除: 两样都没有
      {
        id: 1,
        type: 'create',
        content: '很早的一行',
        created,
        actor_name: null,
        user: null
      }
    ])

    const result = await getLog({ page: 2, limit: 30 })

    expect(findLogsMock).toHaveBeenCalledWith({
      limit: 30,
      offset: 30,
      // 同毫秒写入的日志只按 created 排序时 skip/take 会跨页重复或漏掉; 追加日志的主键就是写入序
      orderBy: [{ id: 'desc' }],
      include: { user: { select: { id: true, name: true, avatar: true } } }
    })
    expect(result).toEqual({
      total: 3,
      logs: [
        {
          id: 3,
          type: 'update',
          content: '在任管理员的操作',
          created: created.toISOString(),
          actorName: 'root',
          user: { id: 1, name: 'root-改名之后', avatar: 'a.avif' }
        },
        {
          id: 2,
          type: 'delete',
          content: '已离任管理员的操作',
          created: created.toISOString(),
          actorName: 'former-admin',
          user: null
        },
        {
          id: 1,
          type: 'create',
          content: '很早的一行',
          created: created.toISOString(),
          actorName: null,
          user: null
        }
      ]
    })
  })
})
