import { describe, expect, it, vi } from 'vitest'
import {
  ADMIN_AUDIT_ACTIONS,
  recordAdminAudit,
  recordSystemAudit,
  truncateAuditSummary
} from '~/server/audit/adminAudit'
import { ADMIN_LOG_CONTENT_LIMIT, ADMIN_LOG_TYPE_MAP } from '~/constants/admin'
import { kunTestActor } from '~/app/api/utils/__tests__/kunTestActor'
import { kunTxDouble } from '~/prisma/__tests__/support/prismaDouble'

const fakeDb = () => {
  const create = vi.fn().mockResolvedValue({})
  return { db: kunTxDouble({ admin_log: { create } }), create }
}

const admin = kunTestActor({ uid: 7, role: 4, name: '鲲' })

describe('truncateAuditSummary', () => {
  it('上限以内原样返回', () => {
    const summary = 'a'.repeat(ADMIN_LOG_CONTENT_LIMIT)
    expect(truncateAuditSummary(summary)).toBe(summary)
  })

  it('超过上限截断并带标记, 与迁移前的 truncateLogContent 逐字节相同', () => {
    const summary = 'a'.repeat(ADMIN_LOG_CONTENT_LIMIT + 1)
    expect(truncateAuditSummary(summary)).toBe(
      `${'a'.repeat(ADMIN_LOG_CONTENT_LIMIT - 15)}...(truncated)`
    )
  })
})

describe('recordAdminAudit', () => {
  it('type 由动作查表得出, 记下操作者的 uid 与名称快照', async () => {
    const { db, create } = fakeDb()
    await recordAdminAudit(db, admin, {
      action: 'appeal.decline',
      summary: '管理员 鲲 拒绝了申诉'
    })
    expect(create.mock.calls).toEqual([
      [
        {
          data: {
            type: 'decline',
            user_id: 7,
            actor_name: '鲲',
            content: '管理员 鲲 拒绝了申诉'
          }
        }
      ]
    ])
  })

  it('正文无条件截断', async () => {
    const { db, create } = fakeDb()
    await recordAdminAudit(db, admin, {
      action: 'user.update',
      summary: '字'.repeat(ADMIN_LOG_CONTENT_LIMIT * 2)
    })
    const { content } = create.mock.calls[0][0].data
    expect(content).toHaveLength(ADMIN_LOG_CONTENT_LIMIT - 1)
    expect(content.endsWith('...(truncated)')).toBe(true)
  })

  it('写入失败原样抛出 (同事务的业务写入随之回滚)', async () => {
    const { db, create } = fakeDb()
    const boom = new Error('insert failed')
    create.mockRejectedValue(boom)
    await expect(
      recordAdminAudit(db, admin, { action: 'comment.delete', summary: 'x' })
    ).rejects.toBe(boom)
  })
})

describe('recordSystemAudit', () => {
  it('挂在给定的账号名下, 不记名称快照', async () => {
    const { db, create } = fakeDb()
    await recordSystemAudit(db, 3, {
      action: 'mail_campaign.finish',
      summary: '群发邮件任务 #1 已发送完毕'
    })
    expect(create.mock.calls[0][0].data).toEqual({
      type: 'update',
      user_id: 3,
      actor_name: null,
      content: '群发邮件任务 #1 已发送完毕'
    })
  })

  it('发起人账号已删除时 user_id 为空', async () => {
    const { db, create } = fakeDb()
    await recordSystemAudit(db, null, {
      action: 'mail_campaign.finish',
      summary: 'x'
    })
    expect(create.mock.calls[0][0].data.user_id).toBeNull()
  })
})

describe('ADMIN_AUDIT_ACTIONS', () => {
  it('动作名是「对象.动作」, 类型都在日志页认识的五种之内', () => {
    for (const [action, type] of Object.entries(ADMIN_AUDIT_ACTIONS)) {
      expect(action).toMatch(/^[a-z0-9_]+\.[a-z0-9_]+$/)
      expect(Object.keys(ADMIN_LOG_TYPE_MAP)).toContain(type)
    }
  })
})
